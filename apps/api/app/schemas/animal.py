from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.ai import ConservationStatus, EntityType, RegionalAlias

CONSERVATION_LABELS_VI: dict[str, str] = {
    "LC": "Ít lo ngại (LC)",
    "NT": "Sắp bị đe dọa (NT)",
    "VU": "Sắp nguy cấp (VU)",
    "EN": "Nguy cấp (EN)",
    "CR": "Cực kỳ nguy cấp (CR)",
    "EW": "Tuyệt chủng ngoài tự nhiên (EW)",
    "EX": "Đã tuyệt chủng (EX)",
    "DOMESTIC": "Vật nuôi phổ biến",
    "MYTHICAL": "Sinh vật thần thoại",
    "UNKNOWN": "Chưa xác định",
}


class LookupRequest(BaseModel):
    """Yêu cầu tra cứu loài vật qua văn bản hoặc giọng nói."""

    query: str = Field(..., min_length=1, max_length=100)
    source_lang: Literal["auto", "vi", "en"] = "auto"
    input_method: Literal["text", "voice_web", "voice_api", "chip", "random"] = "text"

    @field_validator("query")
    @classmethod
    def strip_non_empty(cls, v: str) -> str:
        cleaned = " ".join(v.strip().split())
        if not cleaned:
            raise ValueError("Tên loài vật không được để trống.")
        return cleaned


class AnimalBadgesOut(BaseModel):
    """Bộ nhãn thông tin sinh học và bảo tồn nhanh."""

    taxonomy_class_vi: str | None = None
    habitat_vi: str | None = None
    diet_vi: str | None = None
    conservation_status: ConservationStatus = "UNKNOWN"
    conservation_label_vi: str = "Chưa xác định"
    is_vietnam_endemic: bool = False


class AnimalImageOut(BaseModel):
    """Thông tin một ảnh thực tế kèm ghi nguồn bản quyền."""

    url: str
    thumbnail_url: str | None = None
    caption_vi: str | None = None
    author: str | None = None
    license: str | None = None
    source_name: str
    source_page_url: str | None = None


class AnimalAudioOut(BaseModel):
    """Thông tin một clip âm thanh tiếng kêu loài vật."""

    url: str
    caption_vi: str | None = None
    author: str | None = None
    license: str | None = None
    source_name: str
    source_page_url: str | None = None


class DisambiguationChipOut(BaseModel):
    """Chip gợi ý loài vật cụ thể hoặc thay thế."""

    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    thumbnail_url: str | None = None


class AnimalDetailOut(BaseModel):
    """Hồ sơ chi tiết của một loài vật trả về cho giao diện kết quả và trang chia sẻ."""

    id: str
    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    scientific_name: str | None = None
    entity_type: EntityType
    regional_aliases: list[RegionalAlias] = Field(default_factory=list)
    short_description_vi: str | None = None
    fun_fact_vi: str | None = None
    badges: AnimalBadgesOut
    images: list[AnimalImageOut] = Field(default_factory=list)
    audio_clips: list[AnimalAudioOut] = Field(default_factory=list)
    disambiguation_chips: list[DisambiguationChipOut] = Field(default_factory=list)


class LookupResponse(BaseModel):
    """Phản hồi chuẩn của API tra cứu loài vật."""

    result_type: EntityType
    query: str
    detected_lang: Literal["vi", "en", "other"] = "vi"
    cache_hit: bool = False
    animal: AnimalDetailOut | None = None
    message_vi: str | None = None
    suggestions: list[DisambiguationChipOut] = Field(default_factory=list)


class SuggestItemOut(BaseModel):
    """Một mục gợi ý autocomplete."""

    slug: str
    canonical_name_vi: str
    matched_alias: str
    english_name: str | None = None
    entity_type: EntityType
    thumbnail_url: str | None = None


class SuggestResponse(BaseModel):
    """Phản hồi của API autocomplete."""

    query: str
    items: list[SuggestItemOut] = Field(default_factory=list)


class FeaturedAnimalItemOut(BaseModel):
    """Mục loài vật nổi bật Việt Nam hiển thị dạng chip trên trang chủ."""

    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    is_vietnam_endemic: bool = False
    thumbnail_url: str | None = None


class FeaturedAnimalsResponse(BaseModel):
    """Danh sách loài vật nổi bật Việt Nam."""

    items: list[FeaturedAnimalItemOut] = Field(default_factory=list)
