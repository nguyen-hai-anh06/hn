import logging
import math
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.exceptions import RateLimitExceededError

logger = logging.getLogger("hn.rate_limit")

# Sliding window log trong Redis Sorted Set: [allowed (1/0), retry_after_ms]
_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_req = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('zremrangebyscore', key, '-inf', now_ms - window_ms)
local count = redis.call('zcard', key)
if count >= max_req then
    local oldest = redis.call('zrange', key, 0, 0, 'WITHSCORES')
    local oldest_score = tonumber(oldest[2]) or now_ms
    local retry_ms = (oldest_score + window_ms) - now_ms
    if retry_ms < 1000 then retry_ms = 1000 end
    return {0, retry_ms}
end

redis.call('zadd', key, now_ms, member)
redis.call('pexpire', key, window_ms)
return {1, 0}
"""


def extract_client_ip(request: Request) -> str:
    """Trích xuất IP client an toàn qua reverse proxy hoặc kết nối trực tiếp."""
    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        first_ip = forwarded_for.split(",")[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(
    endpoint: str,
    max_requests: int,
    window_seconds: int = 60,
) -> Callable[[Request], Awaitable[None]]:
    """Tạo FastAPI dependency giới hạn tần suất theo IP (Redis Sorted Set sliding window)."""

    async def _dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return

        redis: Redis | None = getattr(request.app.state, "redis", None)
        if redis is None:
            return

        ip = extract_client_ip(request)
        key = f"hn:rl:{endpoint}:{ip}"
        now_ms = int(time.time() * 1000)
        window_ms = window_seconds * 1000
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"

        try:
            res = await redis.eval(
                _SLIDING_WINDOW_LUA,
                1,
                key,
                str(now_ms),
                str(window_ms),
                str(max_requests),
                member,
            )
            allowed = int(res[0])
            retry_ms = int(res[1])
        except RedisError as exc:
            # Fail-open nếu Redis tạm gián đoạn để tránh sập toàn bộ API
            logger.warning("Rate limiter Redis error for %s: %s", key, exc)
            return

        if allowed == 0:
            retry_seconds = max(1, math.ceil(retry_ms / 1000))
            raise RateLimitExceededError(retry_after_seconds=retry_seconds)

    return _dependency


rate_limit_suggest = rate_limit("suggest", max_requests=60, window_seconds=60)
rate_limit_lookup = rate_limit("lookup", max_requests=20, window_seconds=60)
rate_limit_stt = rate_limit("stt", max_requests=10, window_seconds=60)
rate_limit_auth = rate_limit("auth", max_requests=15, window_seconds=60)
rate_limit_report = rate_limit("report", max_requests=10, window_seconds=60)
