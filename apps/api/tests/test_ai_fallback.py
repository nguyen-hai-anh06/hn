import json

import httpx
import respx

from app.core.config import get_settings
from app.core.exceptions import UpstreamServiceError
from app.providers.ai.base import AIProvider
from app.providers.ai.factory import get_ai_provider
from app.providers.ai.gemini import GeminiAIProvider
from app.providers.ai.openai_compatible import OpenAICompatibleAIProvider
from app.providers.ai.openai_stub import OpenAIProviderStub
from app.providers.ai.resilient import ResilientAIProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult


def _sample_resolution(name: str = "Sao la", slug: str = "sao-la") -> AnimalResolutionSchema:
    return AnimalResolutionSchema(
        entity_type="extant_animal",
        detected_lang="vi",
        canonical_name_vi=name,
        slug=slug,
        english_name="Saola",
        scientific_name="Pseudoryx nghetinhensis",
        taxonomy_class_vi="Thú (Mammalia)",
        habitat_vi="Rừng rậm Trường Sơn",
        diet_vi="Ăn cỏ",
        conservation_status="CR",
        is_vietnam_endemic=True,
        short_description_vi="Loài thú quý hiếm tại Trường Sơn.",
        fun_fact_vi="Được mệnh danh là Kỳ lân châu Á.",
        wikimedia_search_terms=["Saola", "Pseudoryx nghetinhensis"],
    )


@respx.mock
async def test_openai_compatible_resolve_and_stt_for_groq_and_openai() -> None:
    payload_json = _sample_resolution().model_dump_json()
    respx.post("https://api.groq.com/openai/v1/chat/completions").mock(
        return_value=httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": f"```json\n{payload_json}\n```",
                        }
                    }
                ]
            },
        )
    )
    respx.post("https://api.groq.com/openai/v1/audio/transcriptions").mock(
        return_value=httpx.Response(200, json={"text": "con sao la."})
    )

    groq = OpenAICompatibleAIProvider(
        provider_name="groq",
        api_key="gsk_test_key",
        base_url="https://api.groq.com/openai/v1",
        chat_model="llama-3.3-70b-versatile",
        stt_model="whisper-large-v3-turbo",
        use_json_schema=False,
    )

    resolved = await groq.resolve_animal("con sao la", source_lang="vi")
    assert resolved.slug == "sao-la"
    assert resolved.canonical_name_vi == "Sao la"

    stt = await groq.transcribe_audio(b"RIFF....", "audio/wav", hint_lang="vi")
    assert stt.text == "con sao la"
    assert stt.provider == "groq"
    assert stt.detected_lang == "vi"

    # Rate limit 429 must raise UpstreamServiceError
    respx.post("https://api.openai.com/v1/chat/completions").mock(
        return_value=httpx.Response(429, json={"error": {"message": "rate limited"}})
    )
    openai = OpenAICompatibleAIProvider(
        provider_name="openai",
        api_key="sk-test",
        base_url="https://api.openai.com/v1",
        chat_model="gpt-4o-mini",
        stt_model="whisper-1",
        use_json_schema=True,
    )
    try:
        await openai.resolve_animal("tiger", source_lang="en")
        raise AssertionError("Expected UpstreamServiceError on HTTP 429")
    except UpstreamServiceError as exc:
        assert "openai" in str(exc.details)


class _DummyProvider(AIProvider):
    def __init__(self, name: str, *, fail: bool = False) -> None:
        self.name = name
        self.fail = fail
        self.calls = 0

    async def resolve_animal(self, query: str, source_lang: str = "auto") -> AnimalResolutionSchema:
        self.calls += 1
        if self.fail:
            raise UpstreamServiceError(message_vi=f"{self.name} down")
        return _sample_resolution(name=f"{query}-{self.name}", slug="sao-la")

    async def transcribe_audio(
        self, audio_bytes: bytes, mime_type: str, hint_lang: str = "auto"
    ) -> TranscriptionResult:
        self.calls += 1
        if self.fail:
            raise httpx.ReadTimeout("timeout")
        return TranscriptionResult(
            text="con ho",
            detected_lang="vi",
            confidence=0.9,
            provider=self.name,
        )


async def test_resilient_ai_provider_failover_and_circuit_breaker() -> None:
    now = 100.0

    def clock() -> float:
        return now

    primary = _DummyProvider("gemini", fail=True)
    backup = _DummyProvider("groq", fail=False)
    resilient = ResilientAIProvider(
        [("gemini", primary), ("groq", backup)],
        failure_threshold=2,
        cooldown_seconds=60,
        clock=clock,
    )

    # Failure #1: failover to groq, circuit still closed
    r1 = await resilient.resolve_animal("Sao la")
    assert r1.canonical_name_vi == "Sao la-groq"
    assert primary.calls == 1
    assert backup.calls == 1
    assert resilient.is_circuit_open("gemini") is False

    # Failure #2: failover to groq + circuit opens for gemini
    t2 = await resilient.transcribe_audio(b"wav", "audio/wav")
    assert t2.provider == "groq"
    assert primary.calls == 2
    assert backup.calls == 2
    assert resilient.is_circuit_open("gemini") is True

    # Call #3 while circuit is open: primary is skipped directly
    r3 = await resilient.resolve_animal("Sao la")
    assert r3.canonical_name_vi == "Sao la-groq"
    assert primary.calls == 2
    assert backup.calls == 3

    # After cooldown expires & primary recovers -> primary handles again
    now += 65.0
    primary.fail = False
    assert resilient.is_circuit_open("gemini") is False
    r4 = await resilient.resolve_animal("Sao la")
    assert r4.canonical_name_vi == "Sao la-gemini"
    assert primary.calls == 3

    # All failing raises UpstreamServiceError
    primary.fail = True
    backup.fail = True
    try:
        await resilient.resolve_animal("Sao la")
        raise AssertionError("Expected UpstreamServiceError when all providers fail")
    except UpstreamServiceError:
        pass


def test_ai_factory_preserves_stub_and_wires_fallbacks(monkeypatch) -> None:
    get_ai_provider.cache_clear()
    get_settings.cache_clear()

    # OpenAI without key keeps OpenAIProviderStub
    monkeypatch.setenv("AI_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "")
    monkeypatch.setenv("AI_FALLBACK_PROVIDERS", "")
    get_settings.cache_clear()
    get_ai_provider.cache_clear()
    assert isinstance(get_ai_provider(), OpenAIProviderStub)

    # Gemini without fallback keys keeps direct GeminiAIProvider
    monkeypatch.setenv("AI_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "fake_gemini_key")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("AI_FALLBACK_PROVIDERS", "groq,openai")
    get_settings.cache_clear()
    get_ai_provider.cache_clear()
    assert isinstance(get_ai_provider(), GeminiAIProvider)

    # Gemini with Groq key wraps in ResilientAIProvider
    monkeypatch.setenv("GROQ_API_KEY", json.dumps("gsk_real_looking_test")[1:-1])
    get_settings.cache_clear()
    get_ai_provider.cache_clear()
    provider = get_ai_provider()
    assert isinstance(provider, ResilientAIProvider)

    get_ai_provider.cache_clear()
    get_settings.cache_clear()
