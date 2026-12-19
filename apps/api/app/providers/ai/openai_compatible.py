import json
import logging
from typing import Any

import httpx

from app.core.exceptions import UpstreamServiceError
from app.providers.ai.base import AIProvider
from app.providers.ai.gemini import _ANIMAL_SYSTEM_PROMPT
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult

logger = logging.getLogger("hn.ai.openai_compat")

_JSON_SCHEMA_INSTRUCTION = """
Định dạng JSON bắt buộc (chỉ trả về JSON thuần, không bọc markdown):
{
  "entity_type": "extant_animal|extinct_animal|mythical_creature|generic_group|non_animal",
  "detected_lang": "vi|en|other",
  "canonical_name_vi": "string|null",
  "slug": "ascii-kebab-case|null",
  "english_name": "string|null",
  "scientific_name": "string|null",
  "regional_aliases": [{"text": "string", "region": "north|central|south|standard"}],
  "taxonomy_class_vi": "string|null",
  "habitat_vi": "string|null",
  "diet_vi": "string|null",
  "conservation_status": "LC|NT|VU|EN|CR|EW|EX|DOMESTIC|MYTHICAL|UNKNOWN",
  "is_vietnam_endemic": false,
  "short_description_vi": "string|null",
  "fun_fact_vi": "string|null",
  "wikimedia_search_terms": ["string"],
  "disambiguation_suggestions_vi": ["string"],
  "rejection_message_vi": "string|null"
}
""".strip()


def _audio_ext_for_mime(mime_type: str) -> str:
    lower = mime_type.lower()
    if "ogg" in lower:
        return "ogg"
    if "mp4" in lower or "m4a" in lower:
        return "mp4"
    if "wav" in lower:
        return "wav"
    return "webm"


def _detect_transcript_lang(text: str, hint_lang: str) -> str:
    if hint_lang in {"vi", "en"}:
        return hint_lang
    if any(ord(ch) > 127 for ch in text):
        return "vi"
    return "en" if text else "other"


class OpenAICompatibleAIProvider(AIProvider):
    """AIProvider dùng OpenAI-compatible HTTP REST API (hỗ trợ cả OpenAI & Groq)."""

    def __init__(
        self,
        *,
        provider_name: str,
        api_key: str,
        base_url: str,
        chat_model: str,
        stt_model: str,
        use_json_schema: bool = False,
        http_client: httpx.AsyncClient | None = None,
    ) -> None:
        self.provider_name = provider_name
        self._api_key = api_key.strip()
        self._base_url = base_url.rstrip("/")
        self._chat_model = chat_model
        self._stt_model = stt_model
        self._use_json_schema = use_json_schema
        self._http_client = http_client

    def _ensure_key(self) -> None:
        if not self._api_key:
            raise UpstreamServiceError(
                code="AI_NOT_CONFIGURED",
                message_vi=f"Chưa cấu hình API key cho {self.provider_name}.",
            )

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._api_key}"}

    async def _post_chat(self, payload: dict[str, Any]) -> dict[str, Any]:
        if self._http_client is not None:
            resp = await self._http_client.post(
                f"{self._base_url}/chat/completions",
                headers={**self._headers(), "Content-Type": "application/json"},
                json=payload,
                timeout=12.0,
            )
        else:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    f"{self._base_url}/chat/completions",
                    headers={**self._headers(), "Content-Type": "application/json"},
                    json=payload,
                )
        if resp.status_code == 429 or resp.status_code >= 500:
            raise UpstreamServiceError(
                message_vi=f"Nhà cung cấp AI ({self.provider_name}) tạm bận.",
                details={"provider": self.provider_name, "status_code": resp.status_code},
            )
        if resp.status_code >= 400:
            raise UpstreamServiceError(
                message_vi=f"Lỗi phản hồi từ {self.provider_name} ({resp.status_code}).",
                details={"provider": self.provider_name, "status_code": resp.status_code},
            )
        return resp.json()

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        self._ensure_key()
        response_format: dict[str, Any] = {"type": "json_object"}
        if self._use_json_schema:
            schema = AnimalResolutionSchema.model_json_schema()
            response_format = {
                "type": "json_schema",
                "json_schema": {
                    "name": "animal_resolution",
                    "strict": False,
                    "schema": schema,
                },
            }

        payload: dict[str, Any] = {
            "model": self._chat_model,
            "temperature": 0.2,
            "response_format": response_format,
            "messages": [
                {
                    "role": "system",
                    "content": f"{_ANIMAL_SYSTEM_PROMPT}\n\n{_JSON_SCHEMA_INSTRUCTION}",
                },
                {
                    "role": "user",
                    "content": (
                        f'Truy vấn người dùng: "{query}"\n'
                        f'Gợi ý ngôn ngữ đầu vào (source_lang): "{source_lang}"'
                    ),
                },
            ],
        }

        try:
            data = await self._post_chat(payload)
            raw_content = str(data["choices"][0]["message"]["content"]).strip()
            if raw_content.startswith("```"):
                raw_content = raw_content.strip("`")
                if raw_content.startswith("json"):
                    raw_content = raw_content[4:].strip()
            return AnimalResolutionSchema.model_validate(json.loads(raw_content))
        except UpstreamServiceError:
            raise
        except Exception as exc:
            logger.warning("%s resolve_animal error: %s", self.provider_name, exc)
            raise UpstreamServiceError(
                message_vi="Hệ thống AI đang quá tải, vui lòng thử lại sau vài giây nhé.",
                details={"provider": self.provider_name, "reason": str(exc)},
            ) from exc

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        self._ensure_key()
        ext = _audio_ext_for_mime(mime_type)
        files = {"file": (f"voice.{ext}", audio_bytes, mime_type)}
        form_data: dict[str, str] = {
            "model": self._stt_model,
            "response_format": "json",
            "prompt": "Tên loài vật bằng tiếng Việt hoặc tiếng Anh, ngắn gọn không dấu câu.",
        }
        if hint_lang in {"vi", "en"}:
            form_data["language"] = hint_lang

        try:
            if self._http_client is not None:
                resp = await self._http_client.post(
                    f"{self._base_url}/audio/transcriptions",
                    headers=self._headers(),
                    data=form_data,
                    files=files,
                    timeout=12.0,
                )
            else:
                async with httpx.AsyncClient(timeout=12.0) as client:
                    resp = await client.post(
                        f"{self._base_url}/audio/transcriptions",
                        headers=self._headers(),
                        data=form_data,
                        files=files,
                    )

            if resp.status_code == 429 or resp.status_code >= 500:
                raise UpstreamServiceError(
                    message_vi=f"Dịch vụ STT ({self.provider_name}) tạm bận.",
                    details={"provider": self.provider_name, "status_code": resp.status_code},
                )
            resp.raise_for_status()
            body = resp.json()
            text = str(body.get("text") or "").strip().strip(".,!?")
            detected = _detect_transcript_lang(text, hint_lang)
            return TranscriptionResult(
                text=text,
                detected_lang=detected,  # type: ignore[arg-type]
                confidence=0.88 if text else 0.0,
                provider=self.provider_name,
            )
        except UpstreamServiceError:
            raise
        except Exception as exc:
            logger.warning("%s transcribe_audio error: %s", self.provider_name, exc)
            raise UpstreamServiceError(
                message_vi="Không thể nhận diện giọng nói lúc này, bạn thử gõ chữ nhé.",
                details={"provider": self.provider_name, "reason": str(exc)},
            ) from exc
