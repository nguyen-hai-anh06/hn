from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
import respx
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings, get_settings
from app.core.exceptions import UpstreamServiceError
from app.main import create_app
from app.providers.ai.factory import get_ai_provider
from app.providers.ai.gemini import GeminiAIProvider
from app.providers.ai.openai_stub import OpenAIProviderStub
from app.providers.media.xenocanto import XenoCantoMediaProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult


async def test_health_endpoint_ok_and_degraded(monkeypatch) -> None:
    app = create_app()

    class _HealthyRedis:
        async def ping(self) -> bool:
            return True

    class _BrokenRedis:
        async def ping(self) -> bool:
            raise RuntimeError("Redis down")

        async def eval(self, *_args, **_kwargs):
            from redis.exceptions import RedisError

            raise RedisError("Redis down")

    class _OkSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return None

        async def execute(self, _stmt):
            return None

    monkeypatch.setattr("app.api.v1.health.async_session_factory", lambda: _OkSession())
    app.state.redis = _HealthyRedis()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r_ok = await client.get("/api/v1/health")
        assert r_ok.status_code == 200
        assert r_ok.json()["status"] == "ok"
        assert r_ok.json()["database"] == "up"
        assert r_ok.json()["redis"] == "up"
        assert "X-Request-ID" in r_ok.headers

        app.state.redis = _BrokenRedis()
        r_deg = await client.get("/api/v1/health")
        assert r_deg.status_code == 503
        assert r_deg.json()["status"] == "degraded"
        assert r_deg.json()["redis"] == "down"

        # Kiểm tra validation error envelope 422
        r_val = await client.post("/api/v1/animals/lookup", json={"query": "   "})
        assert r_val.status_code == 422
        assert r_val.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_ai_provider_factory_and_openai_stub(monkeypatch) -> None:
    monkeypatch.setenv("AI_PROVIDER", "openai")
    get_settings.cache_clear()
    get_ai_provider.cache_clear()

    stub = get_ai_provider()
    assert isinstance(stub, OpenAIProviderStub)
    with pytest.raises(NotImplementedError):
        await stub.resolve_animal("sao la")
    with pytest.raises(NotImplementedError):
        await stub.transcribe_audio(b"123", "audio/webm")

    monkeypatch.setenv("AI_PROVIDER", "gemini")
    get_settings.cache_clear()
    get_ai_provider.cache_clear()
    gemini = get_ai_provider()
    assert isinstance(gemini, GeminiAIProvider)
    get_settings.cache_clear()
    get_ai_provider.cache_clear()


async def test_gemini_provider_requires_key_and_parses_structured_output(monkeypatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    provider = GeminiAIProvider()

    with pytest.raises(UpstreamServiceError) as exc_info:
        await provider.resolve_animal("sao la")
    assert exc_info.value.code == "AI_NOT_CONFIGURED"

    monkeypatch.setenv("GEMINI_API_KEY", "fake-key-for-unit-test")
    get_settings.cache_clear()
    provider = GeminiAIProvider()

    expected = AnimalResolutionSchema(
        entity_type="extant_animal",
        detected_lang="vi",
        canonical_name_vi="Sao la",
        slug="sao-la",
        english_name="Saola",
        scientific_name="Pseudoryx nghetinhensis",
    )
    fake_client = MagicMock()
    fake_client.aio.models.generate_content = AsyncMock(
        return_value=SimpleNamespace(parsed=expected, text=None)
    )
    provider._client = fake_client

    res = await provider.resolve_animal("sao la", source_lang="vi")
    assert res.canonical_name_vi == "Sao la"
    assert res.slug == "sao-la"

    # Kiểm tra nhánh fallback qua response.text
    fake_client.aio.models.generate_content = AsyncMock(
        return_value=SimpleNamespace(
            parsed=None,
            text=TranscriptionResult(text="cá lóc", detected_lang="vi").model_dump_json(),
        )
    )
    stt_res = await provider.transcribe_audio(b"RIFF....", "audio/wav", hint_lang="vi")
    assert stt_res.text == "cá lóc"
    assert stt_res.provider == "gemini"

    get_settings.cache_clear()


@respx.mock
async def test_xenocanto_provider_filters_quality_and_duration() -> None:
    respx.get("https://xeno-canto.org/api/2/recordings").mock(
        return_value=httpx.Response(
            200,
            json={
                "recordings": [
                    {
                        "id": "101",
                        "q": "C",
                        "length": "0:05",
                        "file": "//xeno-canto.org/101/download",
                        "rec": "Low Quality",
                    },
                    {
                        "id": "102",
                        "q": "A",
                        "length": "1:30",
                        "file": "//xeno-canto.org/102/download",
                        "rec": "Too Long",
                    },
                    {
                        "id": "103",
                        "q": "A",
                        "length": "0:08",
                        "file": "//xeno-canto.org/103/download",
                        "url": "//xeno-canto.org/103",
                        "rec": "Field Recordist",
                    },
                ]
            },
        )
    )

    provider = XenoCantoMediaProvider()
    async with httpx.AsyncClient() as client:
        clips = await provider.fetch_audio(client, "Grus antigone", "Sếu đầu đỏ")

    assert len(clips) == 1
    assert clips[0].url == "https://xeno-canto.org/103/download"
    assert clips[0].source_name == "xenocanto"
    assert clips[0].author == "Field Recordist"


def test_settings_normalizes_cloud_database_url_and_origins() -> None:
    s1 = Settings(
        DATABASE_URL="postgres://user:pass@db.example.com:5432/hn_db?sslmode=require",
        ALLOWED_ORIGINS="https://hn-web.vercel.app, http://localhost:3000",
    )
    assert s1.DATABASE_URL == "postgresql+asyncpg://user:pass@db.example.com:5432/hn_db?ssl=require"
    assert s1.ALLOWED_ORIGINS == ["https://hn-web.vercel.app", "http://localhost:3000"]

    s2 = Settings(DATABASE_URL="postgresql://hn:secret@pg:5432/hn_db")
    assert s2.DATABASE_URL == "postgresql+asyncpg://hn:secret@pg:5432/hn_db"
