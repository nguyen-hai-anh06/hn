import asyncio
from typing import Any

from fastapi import FastAPI, Request
from httpx import ASGITransport, AsyncClient
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.exceptions import AppException, app_exception_handler
from app.core.rate_limit import rate_limit
from app.core.redis import (
    InProcessSingleflight,
    acquire_lock,
    get_json,
    release_lock,
    run_distributed_singleflight,
    set_json,
)


class FakeRedisForCore:
    """Fake Redis tối giản phục vụ kiểm thử singleflight, cache và rate limit."""

    def __init__(self) -> None:
        self.kv: dict[str, str] = {}
        self.zsets: dict[str, list[tuple[str, float]]] = {}
        self.raise_on_ops = False

    async def get(self, key: str) -> str | None:
        if self.raise_on_ops:
            raise RedisError("Connection lost")
        return self.kv.get(key)

    async def setex(self, key: str, _ttl: int, value: str) -> bool:
        if self.raise_on_ops:
            raise RedisError("Connection lost")
        self.kv[key] = value
        return True

    async def set(self, key: str, value: str, nx: bool = False, ex: int | None = None) -> bool:
        if self.raise_on_ops:
            raise RedisError("Connection lost")
        if nx and key in self.kv:
            return False
        self.kv[key] = value
        return True

    async def delete(self, key: str) -> int:
        return 1 if self.kv.pop(key, None) is not None else 0

    async def eval(self, script: str, _numkeys: int, *args: Any) -> Any:
        if self.raise_on_ops:
            raise RedisError("Connection lost")
        key = str(args[0])
        if "zremrangebyscore" in script:
            now_ms = float(args[1])
            window_ms = float(args[2])
            max_req = int(args[3])
            member = str(args[4])

            entries = [
                (m, s) for m, s in self.zsets.get(key, []) if s > (now_ms - window_ms)
            ]
            if len(entries) >= max_req:
                oldest_score = min(s for _, s in entries)
                retry_ms = max(1000, int((oldest_score + window_ms) - now_ms))
                self.zsets[key] = entries
                return [0, retry_ms]

            entries.append((member, now_ms))
            self.zsets[key] = entries
            return [1, 0]

        # Lua release lock
        token = str(args[1])
        if self.kv.get(key) == token:
            del self.kv[key]
            return 1
        return 0


async def test_rate_limit_returns_429_with_vietnamese_envelope(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    get_settings.cache_clear()

    test_app = FastAPI()
    test_app.add_exception_handler(AppException, app_exception_handler)  # type: ignore[arg-type]
    test_app.state.redis = FakeRedisForCore()

    dep = rate_limit("test_ep", max_requests=2, window_seconds=60)

    @test_app.get("/ping")
    async def ping(_request: Request, _rl: None = test_app.dependency_overrides.get(dep) or None):
        return {"ok": True}

    # Gắn dependency trực tiếp
    test_app.router.routes.clear()
    from fastapi import Depends

    @test_app.get("/ping", dependencies=[Depends(dep)])
    async def ping_guarded() -> dict[str, bool]:
        return {"ok": True}

    async with AsyncClient(
        transport=ASGITransport(app=test_app), base_url="http://test"
    ) as client:
        r1 = await client.get("/ping")
        r2 = await client.get("/ping")
        r3 = await client.get("/ping")

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429
    assert int(r3.headers["Retry-After"]) >= 1
    body = r3.json()
    assert body["error"]["code"] == "RATE_LIMIT_EXCEEDED"
    assert "retry_after_seconds" in body["error"]["details"]
    assert "nhanh" in body["error"]["message_vi"]

    get_settings.cache_clear()


async def test_singleflight_executes_producer_only_once_for_5_concurrent_calls() -> None:
    fake_redis = FakeRedisForCore()
    local_flight = InProcessSingleflight()
    calls = 0

    async def cache_check() -> dict[str, str] | None:
        return await get_json(fake_redis, "hn:lookup:auto:capybara")

    async def producer() -> dict[str, str]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.05)
        payload = {"slug": "chuot-lang-nuoc"}
        await set_json(fake_redis, "hn:lookup:auto:capybara", payload, 60)
        return payload

    results = await asyncio.gather(
        *[
            run_distributed_singleflight(
                redis=fake_redis,
                lock_key="hn:lock:lookup:capybara",
                cache_check=cache_check,
                producer=producer,
                local_flight=local_flight,
            )
            for _ in range(5)
        ]
    )

    assert calls == 1
    assert len(results) == 5
    assert all(r["slug"] == "chuot-lang-nuoc" for r in results)


async def test_distributed_lock_across_separate_workers_coalesces() -> None:
    fake_redis = FakeRedisForCore()
    calls = 0

    async def cache_check() -> dict[str, str] | None:
        return await get_json(fake_redis, "hn:lookup:auto:capybara")

    async def producer() -> dict[str, str]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.12)
        payload = {"slug": "chuot-lang-nuoc"}
        await set_json(fake_redis, "hn:lookup:auto:capybara", payload, 60)
        return payload

    # Không dùng chung local_flight -> mô phỏng 5 worker khác nhau dùng chung Redis
    results = await asyncio.gather(
        *[
            run_distributed_singleflight(
                redis=fake_redis,
                lock_key="hn:lock:lookup:capybara",
                cache_check=cache_check,
                producer=producer,
                local_flight=None,
            )
            for _ in range(5)
        ]
    )

    assert calls == 1
    assert all(r["slug"] == "chuot-lang-nuoc" for r in results)


async def test_redis_helpers_degrade_gracefully_on_redis_error() -> None:
    broken = FakeRedisForCore()
    broken.raise_on_ops = True

    assert await get_json(broken, "k") is None
    assert await set_json(broken, "k", {"a": 1}, 10) is False
    assert await acquire_lock(broken, "lock") is None
    await release_lock(broken, "lock", "tok")
