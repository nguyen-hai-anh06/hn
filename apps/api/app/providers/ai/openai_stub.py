from app.providers.ai.base import AIProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult


class OpenAIProviderStub(AIProvider):
    """Khung dự phòng cho OpenAI Provider (sẽ hoàn thiện ở Phase 6 Multi-Provider)."""

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        raise NotImplementedError(
            "OpenAIProvider chưa được kích hoạt; vui lòng cấu hình AI_PROVIDER=gemini."
        )

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        raise NotImplementedError(
            "OpenAIProvider STT chưa được kích hoạt; vui lòng cấu hình AI_PROVIDER=gemini."
        )
