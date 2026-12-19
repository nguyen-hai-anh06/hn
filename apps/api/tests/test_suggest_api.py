import uuid
from types import SimpleNamespace
from typing import Any

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.api.v1.animals import get_suggest_service
from app.api.v1.animals import router as animals_router
from app.core.config import get_settings
from app.db.session import get_db
from app.services.suggest_service import SuggestService
from tests.test_rate_limit import FakeRedisForCore


class _FakeResult:
    def __init__(self, rows: list[Any]) -> None:
        self._rows = rows

    def all(self) -> list[Any]:
        return self._rows


class _FakeSuggestDB:
    def __init__(self, rows: list[Any]) -> None:
        self._rows = rows
        self.exec_count = 0

    async def execute(self, _stmt: Any) -> _FakeResult:
        self.exec_count += 1
        return _FakeResult(self._rows)


async def test_suggest_returns_deduplicated_items_and_uses_redis_cache(monkeypatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "false")
    get_settings.cache_clear()

    ca_loc_id = uuid.uuid4()
    ca_loc_animal = SimpleNamespace(
        id=ca_loc_id,
        slug="ca-loc",
        canonical_name_vi="Cá lóc",
        english_name="Striped snakehead",
        entity_type="extant_animal",
        primary_image_url="https://upload.wikimedia.org/ca-loc.jpg",
        media=[],
    )
    alias_north = SimpleNamespace(
        alias_text="Cá quả",
        alias_normalized="ca qua",
        region="north",
    )
    alias_south = SimpleNamespace(
        alias_text="Cá lóc",
        alias_normalized="ca loc",
        region="south",
    )

    fake_db = _FakeSuggestDB(
        rows=[
            (alias_north, ca_loc_animal, 0.85),
            (alias_south, ca_loc_animal, 0.55),
        ]
    )
    fake_redis = FakeRedisForCore()

    app = FastAPI()
    app.state.redis = fake_redis
    app.include_router(animals_router, prefix="/api/v1")
    app.dependency_overrides[get_db] = lambda: fake_db
    app.dependency_overrides[get_suggest_service] = lambda: SuggestService()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r1 = await client.get("/api/v1/animals/suggest", params={"q": "cá qu"})
        r2 = await client.get("/api/v1/animals/suggest", params={"q": "cá qu"})
        r_short = await client.get("/api/v1/animals/suggest", params={"q": "c"})

    assert r1.status_code == 200
    body1 = r1.json()
    assert len(body1["items"]) == 1
    assert body1["items"][0]["slug"] == "ca-loc"
    assert body1["items"][0]["matched_alias"] == "Cá quả (Bắc)"

    assert r2.status_code == 200
    assert r2.json()["items"] == body1["items"]
    assert fake_db.exec_count == 1  # Lần 2 phục vụ từ Redis cache

    assert r_short.status_code == 200
    assert r_short.json()["items"] == []

    get_settings.cache_clear()
