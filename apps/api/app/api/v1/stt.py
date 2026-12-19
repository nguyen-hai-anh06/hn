from typing import Literal

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.core.exceptions import PayloadTooLargeError
from app.core.rate_limit import rate_limit_stt
from app.providers.ai.base import AIProvider
from app.providers.ai.factory import get_ai_provider
from app.schemas.ai import TranscriptionResult
from app.services.stt_service import MAX_AUDIO_BYTES, STTService

router = APIRouter(prefix="/stt", tags=["stt"])


def get_stt_service(
    ai_provider: AIProvider = Depends(get_ai_provider),
) -> STTService:
    return STTService(ai_provider=ai_provider)


@router.post(
    "/transcribe",
    response_model=TranscriptionResult,
    dependencies=[Depends(rate_limit_stt)],
)
async def transcribe_speech(
    file: UploadFile = File(..., description="Tệp ghi âm WebM/OGG/MP4/WAV (tối đa 5 MB)"),
    hint_lang: Literal["auto", "vi", "en"] = Form(default="auto"),
    service: STTService = Depends(get_stt_service),
) -> TranscriptionResult:
    """Chuyển đoạn ghi âm ngắn từ trình duyệt thành tên loài vật (Hybrid STT Fallback)."""
    # Đọc tối đa MAX_AUDIO_BYTES + 1 byte để chặn tệp quá khổ sớm
    audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise PayloadTooLargeError(
            message_vi="Đoạn ghi âm vượt quá giới hạn 5 MB, vui lòng nói ngắn hơn 10 giây."
        )

    return await service.transcribe(
        audio_bytes=audio_bytes,
        content_type=file.content_type,
        hint_lang=hint_lang,
    )
