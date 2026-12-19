from functools import lru_cache

from app.core.config import Settings, get_settings
from app.providers.ai.base import AIProvider
from app.providers.ai.gemini import GeminiAIProvider
from app.providers.ai.openai_compatible import OpenAICompatibleAIProvider
from app.providers.ai.openai_stub import OpenAIProviderStub
from app.providers.ai.resilient import ResilientAIProvider


def _build_single_provider(name: str, settings: Settings) -> AIProvider | None:
    norm = name.strip().lower()
    if norm == "gemini":
        return GeminiAIProvider()
    if norm == "openai":
        if not settings.OPENAI_API_KEY.strip():
            return None
        return OpenAICompatibleAIProvider(
            provider_name="openai",
            api_key=settings.OPENAI_API_KEY,
            base_url=settings.OPENAI_BASE_URL,
            chat_model=settings.OPENAI_MODEL,
            stt_model=settings.OPENAI_STT_MODEL,
            use_json_schema=True,
        )
    if norm == "groq":
        if not settings.GROQ_API_KEY.strip():
            return None
        return OpenAICompatibleAIProvider(
            provider_name="groq",
            api_key=settings.GROQ_API_KEY,
            base_url=settings.GROQ_BASE_URL,
            chat_model=settings.GROQ_MODEL,
            stt_model=settings.GROQ_STT_MODEL,
            use_json_schema=False,
        )
    return None


@lru_cache
def get_ai_provider() -> AIProvider:
    """Factory chọn AIProvider theo cấu hình AI_PROVIDER kèm Auto-Failover nếu có fallback key."""
    settings = get_settings()
    provider_name = settings.AI_PROVIDER.strip().lower()

    if provider_name == "openai" and not settings.OPENAI_API_KEY.strip():
        return OpenAIProviderStub()

    primary = _build_single_provider(provider_name, settings)
    if primary is None:
        provider_name = "gemini"
        primary = GeminiAIProvider()

    fallbacks: list[tuple[str, AIProvider]] = []
    for fb_name in settings.AI_FALLBACK_PROVIDERS:
        if fb_name == provider_name:
            continue
        if fb_name == "gemini" and (
            not settings.GEMINI_API_KEY.strip()
            or settings.GEMINI_API_KEY.strip() == "your_gemini_api_key_here"
        ):
            continue
        fb_provider = _build_single_provider(fb_name, settings)
        if fb_provider is not None:
            fallbacks.append((fb_name, fb_provider))

    if fallbacks:
        return ResilientAIProvider(
            [(provider_name, primary), *fallbacks],
            failure_threshold=settings.AI_CIRCUIT_BREAKER_THRESHOLD,
            cooldown_seconds=settings.AI_CIRCUIT_BREAKER_COOLDOWN_SECONDS,
        )
    return primary
