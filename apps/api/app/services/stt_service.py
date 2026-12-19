import logging
from typing import Literal

from app.core.exceptions import BadRequestError, PayloadTooLargeError
from app.providers.ai.base import AIProvider
from app.schemas.ai import TranscriptionResult

logger = logging.getLogger("hn.stt")

MAX_AUDIO_BYTES = 5 * 1024 * 1024  # 5 MB
MIN_AUDIO_BYTES = 12

# Ánh xạ các Content-Type hợp lệ sang MIME chuẩn (webm, ogg, mp4, wav)
_MIME_ALIASES: dict[str, str] = {
    "audio/webm": "audio/webm",
    "video/webm": "audio/webm",
    "audio/ogg": "audio/ogg",
    "application/ogg": "audio/ogg",
    "audio/mp4": "audio/mp4",
    "video/mp4": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/wav": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/wave": "audio/wav",
}


def _detect_magic_format(data: bytes) -> str | None:
    """Nhận diện định dạng container âm thanh qua magic bytes đầu tệp."""
    if len(data) < MIN_AUDIO_BYTES:
        return None
    if data.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if data.startswith(b"OggS"):
        return "audio/ogg"
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav"
    if b"ftyp" in data[4:12]:
        return "audio/mp4"
    return None


def _clean_transcribed_text(raw_text: str) -> str:
    """Làm sạch dấu câu thừa ở đầu/cuối và gộp khoảng trắng."""
    cleaned = " ".join(raw_text.strip().split())
    return cleaned.strip(".,!?;:\"'`()[]{}").strip()


class STTService:
    """Dịch vụ xác thực tệp ghi âm ngắn và chuyển giọng nói thành tên loài vật."""

    def __init__(self, ai_provider: AIProvider) -> None:
        self._ai = ai_provider

    async def transcribe(
        self,
        audio_bytes: bytes,
        content_type: str | None,
        hint_lang: Literal["auto", "vi", "en"] = "auto",
    ) -> TranscriptionResult:
        if len(audio_bytes) > MAX_AUDIO_BYTES:
            raise PayloadTooLargeError(
                message_vi="Đoạn ghi âm vượt quá giới hạn 5 MB, vui lòng nói ngắn hơn 10 giây."
            )

        if len(audio_bytes) < MIN_AUDIO_BYTES:
            raise BadRequestError(
                code="INVALID_AUDIO",
                message_vi="Đoạn ghi âm quá ngắn hoặc trống, bạn thử nói lại nhé.",
            )

        base_mime = (content_type or "").split(";", 1)[0].strip().lower()
        normalized_mime = _MIME_ALIASES.get(base_mime)
        if not normalized_mime:
            raise BadRequestError(
                code="UNSUPPORTED_AUDIO_FORMAT",
                message_vi=(
                    "Định dạng âm thanh không được hỗ trợ. Chỉ chấp nhận WebM, OGG, MP4 hoặc WAV."
                ),
            )

        detected_mime = _detect_magic_format(audio_bytes)
        if detected_mime != normalized_mime:
            logger.warning(
                "Audio magic mismatch: header=%s normalized=%s detected=%s",
                base_mime,
                normalized_mime,
                detected_mime,
            )
            raise BadRequestError(
                code="INVALID_AUDIO_SIGNATURE",
                message_vi=(
                    "Nội dung tệp âm thanh không khớp định dạng khai báo, "
                    "vui lòng ghi âm lại hoặc gõ tên loài vật."
                ),
            )

        result = await self._ai.transcribe_audio(
            audio_bytes=audio_bytes,
            mime_type=normalized_mime,
            hint_lang=hint_lang,
        )

        cleaned_text = _clean_transcribed_text(result.text)
        if not cleaned_text:
            return TranscriptionResult(
                text="",
                detected_lang=result.detected_lang,
                confidence=0.0,
                provider=result.provider,
            )

        return TranscriptionResult(
            text=cleaned_text[:100],
            detected_lang=result.detected_lang,
            confidence=result.confidence,
            provider=result.provider,
        )
