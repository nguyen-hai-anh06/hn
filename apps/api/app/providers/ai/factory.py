from functools import lru_cache

from app.core.config import get_settings
from app.providers.ai.base import AIProvider
from app.providers.ai.gemini import GeminiAIProvider
from app.providers.ai.openai_stub import OpenAIProviderStub


@lru_cache
def get_ai_provider() -> AIProvider:
    """Factory chọn AIProvider theo cấu hình AI_PROVIDER."""
    settings = get_settings()
    provider_name = settings.AI_PROVIDER.strip().lower()
    if provider_name == "openai":
        return OpenAIProviderStub()
    return GeminiAIProvider()
