import asyncio
import json
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from redis.asyncio import Redis
from redis.exceptions import RedisError

logger = logging.getLogger("hn.redis")

_RELEASE_LOCK_LUA = """
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
else
    return 0
end
"""


async def get_json(redis: Redis | None, key: str) -> Any | None:
    """Đọc giá trị JSON từ Redis, trả None an toàn nếu miss hoặc Redis lỗi."""
    if redis is None:
        return None
    try:
        raw = await redis.get(key)
        if raw is None:
            return None
        return json.loads(raw)
    except (RedisError, json.JSONDecodeError) as exc:
        logger.warning("Redis get_json failed for key=%s: %s", key, exc)
        return None


async def set_json(redis: Redis | None, key: str, value: Any, ttl_seconds: int) -> bool:
    """Ghi giá trị JSON vào Redis kèm TTL; lỗi Redis sẽ bỏ qua an toàn."""
    if redis is None:
        return False
    try:
        payload = json.dumps(value, ensure_ascii=False)
        await redis.setex(key, ttl_seconds, payload)
        return True
    except (RedisError, TypeError) as exc:
        logger.warning("Redis set_json failed for key=%s: %s", key, exc)
        return False


async def delete_key(redis: Redis | None, key: str) -> bool:
    """Xóa khóa khỏi Redis."""
    if redis is None:
        return False
    try:
        await redis.delete(key)
        return True
    except RedisError as exc:
        logger.warning("Redis delete_key failed for key=%s: %s", key, exc)
        return False


async def acquire_lock(
    redis: Redis | None,
    lock_key: str,
    ttl_seconds: int = 15,
) -> str | None:
    """Giữ khóa phân tán (SET NX EX); trả về token nếu thành công, None nếu đã bị giữ."""
    if redis is None:
        return None
    token = str(uuid.uuid4())
    try:
        acquired = await redis.set(lock_key, token, nx=True, ex=ttl_seconds)
        return token if acquired else None
    except RedisError as exc:
        logger.warning("Redis acquire_lock failed for key=%s: %s", lock_key, exc)
        return None


async def release_lock(redis: Redis | None, lock_key: str, token: str | None) -> None:
    """Giải phóng khóa phân tán đúng chủ sở hữu bằng Lua script."""
    if redis is None or not token:
        return
    try:
        await redis.eval(_RELEASE_LOCK_LUA, 1, lock_key, token)
    except RedisError as exc:
        logger.warning("Redis release_lock failed for key=%s: %s", lock_key, exc)


class InProcessSingleflight:
    """Singleflight nội bộ tiến trình đảm bảo không gọi trùng trong cùng worker."""

    def __init__(self) -> None:
        self._inflight: dict[str, asyncio.Future[Any]] = {}
        self._guard = asyncio.Lock()

    async def run[T](
        self,
        key: str,
        fn: Callable[[], Awaitable[T]],
    ) -> tuple[T, bool]:
        """Chạy fn một lần cho key; các caller đến đồng thời nhận chung kết quả (coalesced=True)."""
        async with self._guard:
            existing = self._inflight.get(key)
            if existing is None:
                loop = asyncio.get_running_loop()
                fut: asyncio.Future[Any] = loop.create_future()
                self._inflight[key] = fut
                is_owner = True
            else:
                fut = existing
                is_owner = False

        if not is_owner:
            result = await asyncio.shield(fut)
            return result, True

        try:
            result = await fn()
            if not fut.done():
                fut.set_result(result)
            return result, False
        except BaseException as exc:
            if not fut.done():
                fut.set_exception(exc)
            raise
        finally:
            async with self._guard:
                self._inflight.pop(key, None)


async def run_distributed_singleflight[T](
    redis: Redis | None,
    lock_key: str,
    cache_check: Callable[[], Awaitable[T | None]],
    producer: Callable[[], Awaitable[T]],
    local_flight: InProcessSingleflight | None = None,
    lock_ttl_seconds: int = 15,
    wait_timeout_seconds: float = 12.0,
) -> T:
    """
    Điều phối singleflight qua Redis lock (cho đa worker) kết hợp InProcessSingleflight.
    Đảm bảo tại một thời điểm chỉ có duy nhất một luồng chạy producer() cho cùng lock_key.
    """

    async def _distributed_exec() -> T:
        if redis is None:
            return await producer()

        token = await acquire_lock(redis, lock_key, ttl_seconds=lock_ttl_seconds)
        if token is not None:
            try:
                cached = await cache_check()
                if cached is not None:
                    return cached
                return await producer()
            finally:
                await release_lock(redis, lock_key, token)

        # Khóa đang được worker khác giữ: chờ cache được nạp với khoảng nghỉ ngắn
        deadline = time.monotonic() + wait_timeout_seconds
        while time.monotonic() < deadline:
            await asyncio.sleep(0.08)
            cached = await cache_check()
            if cached is not None:
                return cached
            # Thử giành khóa lại nếu khóa cũ đã được giải phóng/hết hạn
            retry_token = await acquire_lock(redis, lock_key, ttl_seconds=lock_ttl_seconds)
            if retry_token is not None:
                try:
                    cached = await cache_check()
                    if cached is not None:
                        return cached
                    return await producer()
                finally:
                    await release_lock(redis, lock_key, retry_token)

        return await producer()

    if local_flight is not None:
        result, _ = await local_flight.run(lock_key, _distributed_exec)
        return result
    return await _distributed_exec()
