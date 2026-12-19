from typing import Literal

from pydantic import BaseModel, Field

EntityType = Literal[
    "extant_animal",
    "extinct_animal",
    "mythical_creature",
    "generic_group",
    "non_animal",
]

ConservationStatus = Literal[
    "LC",
    "NT",
    "VU",
    "EN",
    "CR",
    "EW",
    "EX",
    "DOMESTIC",
    "MYTHICAL",
    "UNKNOWN",
]


class RegionalAlias(BaseModel):
    """Tên gọi vùng miền Việt Nam hoặc tên chuẩn."""

    text: str
    region: Literal["north", "central", "south", "standard"] = "standard"


class AnimalResolutionSchema(BaseModel):
    """Schema JSON có cấu trúc bắt buộc khi AIProvider chuẩn hóa và mô tả loài vật."""

    entity_type: EntityType
    detected_lang: Literal["vi", "en", "other"] = "vi"
    canonical_name_vi: str | None = None
    slug: str | None = None
    english_name: str | None = None
    scientific_name: str | None = None
    regional_aliases: list[RegionalAlias] = Field(default_factory=list)
    taxonomy_class_vi: str | None = None
    habitat_vi: str | None = None
    diet_vi: str | None = None
    conservation_status: ConservationStatus = "UNKNOWN"
    is_vietnam_endemic: bool = False
    short_description_vi: str | None = None
    fun_fact_vi: str | None = None
    wikimedia_search_terms: list[str] = Field(default_factory=list)
    disambiguation_suggestions_vi: list[str] = Field(default_factory=list)
    rejection_message_vi: str | None = None


class TranscriptionResult(BaseModel):
    """Kết quả nhận diện giọng nói từ âm thanh ngắn."""

    text: str
    detected_lang: Literal["vi", "en", "other"] = "vi"
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    provider: str = "gemini"
