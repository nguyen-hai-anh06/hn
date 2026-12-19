from abc import ABC, abstractmethod

from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult


class AIProvider(ABC):
    """Interface trừu tượng cho tầng AI (chuẩn hóa loài vật và nhận diện giọng nói)."""

    @abstractmethod
    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        """Chuẩn hóa tên/phương ngữ, phân loại thực thể và tạo mô tả ngắn tiếng Việt."""
        ...

    @abstractmethod
    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        """Nhận diện tên loài vật từ đoạn âm thanh ngắn (tiếng Việt vùng miền / tiếng Anh)."""
        ...
