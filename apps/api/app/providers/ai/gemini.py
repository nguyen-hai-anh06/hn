import asyncio
import logging

from google import genai
from google.genai import types

from app.core.config import get_settings
from app.core.exceptions import UpstreamServiceError
from app.providers.ai.base import AIProvider
from app.schemas.ai import AnimalResolutionSchema, TranscriptionResult

logger = logging.getLogger("hn.ai.gemini")

_ANIMAL_SYSTEM_PROMPT = """
Bạn là chuyên gia sinh học và ngôn ngữ học Việt Nam của ứng dụng "hn — Gọi tên, thấy muôn loài".
Nhiệm vụ của bạn là nhận một truy vấn tên loài vật (Tiếng Việt chuẩn, tiếng Việt không dấu,
phương ngữ Bắc–Trung–Nam, hoặc Tiếng Anh/tên khoa học), chuẩn hóa chính xác thành thực thể sinh học
hoặc văn hóa tương ứng và trả về JSON theo đúng schema quy định.

Quy tắc bắt buộc:
1. Phân loại entity_type thật chính xác:
   - "extant_animal": Động vật có thật hiện đang tồn tại (kể cả vật nuôi, côn trùng, cá, chim...).
   - "extinct_animal": Động vật có thật nhưng đã tuyệt chủng
     (VD: khủng long bạo chúa, voi ma mút, chim dodo).
   - "mythical_creature": Sinh vật thần thoại / văn hóa dân gian
     (VD: con rồng, phượng hoàng, kỳ lân). Trong short_description_vi PHẢI nêu rõ
     đây là sinh vật truyền thuyết, không tồn tại ngoài tự nhiên.
   - "generic_group": Tên nhóm loài quá chung chung
     (VD: "cá", "chim", "chó", "mèo", "rắn", "côn trùng")
     và điền 4-6 loài cụ thể phổ biến bằng tiếng Việt vào disambiguation_suggestions_vi.
   - "non_animal": Mọi thứ không phải loài vật (đồ vật, cây cối, người, từ tục tĩu/nhạy cảm).
     Khi là non_animal, viết rejection_message_vi lịch sự bằng tiếng Việt
     và gợi ý 3 loài vật nổi bật.

2. Phương ngữ Việt Nam Bắc–Trung–Nam:
   - Nhận diện và ánh xạ chuẩn xác các tên vùng miền phổ biến:
     lợn/heo, cá quả/cá tràu/cá lóc, bọ ngựa/ngựa trời, nhím/dím, ốc nhồi/ốc bươu,
     con dông/nhông cát/kỳ nhông, con cọp/hổ, con trút/tê tê, cù lần/cu li...
   - Điền regional_aliases với region trong {"north", "central", "south", "standard"}.

3. Nội dung an toàn cho trẻ em và súc tích:
   - short_description_vi: 2–3 câu tiếng Việt tự nhiên, tối đa 65 từ,
     dễ hiểu cho học sinh và phụ huynh.
   - TUYỆT ĐỐI không mô tả máu me, cảnh giết mổ hoặc chế biến món ăn từ động vật.
   - fun_fact_vi: 1 câu sự thật thú vị, ngắn gọn, chính xác.
   - slug: ASCII kebab-case viết thường từ canonical_name_vi (VD: "chuot-lang-nuoc").
   - wikimedia_search_terms: 2-3 từ khóa tiếng Anh/tên khoa học chuẩn nhất để tìm ảnh thật;
     với mythical_creature ưu tiên tranh/tượng văn hóa (VD: "Vietnamese dragon sculpture").
""".strip()

_STT_SYSTEM_PROMPT = """
Bạn là bộ nhận diện giọng nói chuyên biệt cho tên loài vật bằng Tiếng Việt (giọng Bắc, Trung, Nam)
và Tiếng Anh. Hãy chép lại chính xác nhất tên loài vật mà người nói vừa đọc (ngắn gọn, bỏ từ đệm
như "à", "ừm", "tìm cho tôi"). Không thêm dấu chấm câu thừa ở cuối.
Nếu đoạn âm thanh im lặng, chỉ có tạp âm hoặc không nghe rõ lời nói, hãy trả về text rỗng ""
và confidence = 0.0.
""".strip()


class GeminiAIProvider(AIProvider):
    """Triển khai AIProvider mặc định sử dụng Google Gemini SDK (google-genai)."""

    def __init__(self) -> None:
        settings = get_settings()
        self._api_key = settings.GEMINI_API_KEY
        self._model = settings.GEMINI_MODEL
        self._client: genai.Client | None = None

    def _get_client(self) -> genai.Client:
        if not self._api_key or self._api_key == "your_gemini_api_key_here":
            raise UpstreamServiceError(
                code="AI_NOT_CONFIGURED",
                message_vi=(
                    "Chưa cấu hình GEMINI_API_KEY cho tra cứu mở rộng. "
                    "Bạn vẫn có thể tra các loài có sẵn trong kho dữ liệu nhé!"
                ),
            )
        if self._client is None:
            self._client = genai.Client(api_key=self._api_key)
        return self._client

    async def resolve_animal(
        self,
        query: str,
        source_lang: str = "auto",
    ) -> AnimalResolutionSchema:
        client = self._get_client()
        prompt = (
            f'Truy vấn người dùng: "{query}"\n'
            f'Gợi ý ngôn ngữ đầu vào (source_lang): "{source_lang}"\n'
            "Hãy phân tích và trả về JSON đúng schema."
        )

        config = types.GenerateContentConfig(
            system_instruction=_ANIMAL_SYSTEM_PROMPT,
            temperature=0.2,
            response_mime_type="application/json",
            response_schema=AnimalResolutionSchema,
        )

        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                response = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=self._model,
                        contents=prompt,
                        config=config,
                    ),
                    timeout=12.0,
                )
                if isinstance(response.parsed, AnimalResolutionSchema):
                    return response.parsed
                if response.text:
                    return AnimalResolutionSchema.model_validate_json(response.text)
                raise ValueError("Gemini returned empty response")
            except TimeoutError as exc:
                last_exc = exc
                logger.warning("Gemini resolve_animal timeout (attempt %d)", attempt + 1)
            except UpstreamServiceError:
                raise
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "Gemini resolve_animal error (attempt %d): %s",
                    attempt + 1,
                    exc,
                )
            if attempt < 2:
                await asyncio.sleep(0.5 * (attempt + 1))

        raise UpstreamServiceError(
            message_vi="Hệ thống AI đang quá tải, vui lòng thử lại sau vài giây nhé.",
            details={"reason": str(last_exc)} if last_exc else None,
        )

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        hint_lang: str = "auto",
    ) -> TranscriptionResult:
        client = self._get_client()
        prompt = (
            f"Ngôn ngữ gợi ý: {hint_lang}. "
            "Hãy nghe đoạn ghi âm và trả về tên loài vật dưới dạng JSON theo schema."
        )
        audio_part = types.Part.from_bytes(data=audio_bytes, mime_type=mime_type)
        config = types.GenerateContentConfig(
            system_instruction=_STT_SYSTEM_PROMPT,
            temperature=0.1,
            response_mime_type="application/json",
            response_schema=TranscriptionResult,
        )

        last_exc: Exception | None = None
        for attempt in range(2):
            try:
                response = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=self._model,
                        contents=[prompt, audio_part],
                        config=config,
                    ),
                    timeout=12.0,
                )
                if isinstance(response.parsed, TranscriptionResult):
                    parsed = response.parsed
                    parsed.provider = "gemini"
                    return parsed
                if response.text:
                    parsed = TranscriptionResult.model_validate_json(response.text)
                    parsed.provider = "gemini"
                    return parsed
                raise ValueError("Gemini returned empty transcription payload")
            except TimeoutError as exc:
                last_exc = exc
                logger.warning("Gemini transcribe_audio timeout (attempt %d)", attempt + 1)
            except UpstreamServiceError:
                raise
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "Gemini transcribe_audio failed (attempt %d): %s",
                    attempt + 1,
                    exc,
                )
            if attempt == 0:
                await asyncio.sleep(0.4)

        if isinstance(last_exc, TimeoutError):
            raise UpstreamServiceError(
                message_vi="Nhận diện giọng nói quá thời gian chờ, vui lòng thử nói lại nhé."
            ) from last_exc

        raise UpstreamServiceError(
            message_vi="Không thể nhận diện giọng nói lúc này, bạn thử gõ chữ nhé."
        )
