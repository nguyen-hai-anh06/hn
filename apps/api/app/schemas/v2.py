import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _validate_email(value: str) -> str:
    cleaned = value.strip().lower()
    if len(cleaned) > 255 or not _EMAIL_RE.match(cleaned):
        raise ValueError("Địa chỉ email không hợp lệ.")
    return cleaned


class MagicLinkRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    next_path: str = Field(default="/", max_length=200)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _validate_email(v)


class MagicLinkResponse(BaseModel):
    sent: bool = True
    message_vi: str
    expires_in_seconds: int
    dev_magic_token: str | None = None
    dev_login_url: str | None = None


class MagicLinkVerifyRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)


class GoogleAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=20, max_length=4096)


class UserOut(BaseModel):
    id: str
    email: str
    display_name: str
    avatar_url: str | None = None
    role: Literal["user", "admin"]
    auth_provider: str


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in_seconds: int
    user: UserOut


class VaultSyncItemIn(BaseModel):
    slug: str = Field(..., min_length=1, max_length=160)
    saved_at: int = Field(..., ge=0)


class VaultSyncRequest(BaseModel):
    history: list[VaultSyncItemIn] = Field(default_factory=list, max_length=100)
    favorites: list[VaultSyncItemIn] = Field(default_factory=list, max_length=300)


class VaultSyncItemOut(BaseModel):
    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    scientific_name: str | None = None
    thumbnail_url: str | None = None
    entity_type: str
    saved_at: int


class VaultStateResponse(BaseModel):
    history: list[VaultSyncItemOut]
    favorites: list[VaultSyncItemOut]


class AnimalReportCreateRequest(BaseModel):
    reason: Literal["broken_image", "wrong_image", "wrong_info", "other"]
    note: str | None = Field(default=None, max_length=500)


class AnimalReportCreateResponse(BaseModel):
    id: str
    slug: str
    status: str
    message_vi: str


class AdminReportOut(BaseModel):
    id: str
    animal_slug: str
    animal_name_vi: str
    reason: str
    note: str | None = None
    status: str
    reporter_email: str | None = None
    created_at: datetime
    resolved_at: datetime | None = None


class AdminReportListResponse(BaseModel):
    items: list[AdminReportOut]
    total: int


class AdminReportUpdateRequest(BaseModel):
    status: Literal["open", "resolved", "dismissed"]


class AdminRegionalAliasIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=200)
    region: Literal["north", "central", "south", "standard"] = "standard"


class AdminAnimalMediaOut(BaseModel):
    id: str
    media_type: str
    url: str
    thumbnail_url: str | None = None
    source_name: str
    license: str | None = None
    sort_order: int
    is_verified: bool


class AdminAnimalSummaryOut(BaseModel):
    id: str
    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    scientific_name: str | None = None
    entity_type: str
    conservation_status: str
    is_vietnam_endemic: bool
    is_curated: bool
    primary_image_url: str | None = None
    open_reports_count: int = 0
    search_count: int = 0


class AdminAnimalListResponse(BaseModel):
    items: list[AdminAnimalSummaryOut]
    total: int


class AdminAnimalDetailResponse(BaseModel):
    id: str
    slug: str
    canonical_name_vi: str
    english_name: str | None = None
    scientific_name: str | None = None
    entity_type: str
    taxonomy_class_vi: str | None = None
    habitat_vi: str | None = None
    diet_vi: str | None = None
    conservation_status: str
    is_vietnam_endemic: bool
    is_curated: bool
    short_description_vi: str | None = None
    fun_fact_vi: str | None = None
    primary_image_url: str | None = None
    regional_aliases: list[AdminRegionalAliasIn] = Field(default_factory=list)
    media: list[AdminAnimalMediaOut] = Field(default_factory=list)


class AdminAnimalCreateRequest(BaseModel):
    slug: str | None = Field(default=None, max_length=160)
    canonical_name_vi: str = Field(..., min_length=1, max_length=200)
    english_name: str | None = Field(default=None, max_length=200)
    scientific_name: str | None = Field(default=None, max_length=200)
    entity_type: Literal[
        "extant_animal", "extinct_animal", "mythical_creature", "generic_group"
    ] = "extant_animal"
    taxonomy_class_vi: str | None = Field(default=None, max_length=120)
    habitat_vi: str | None = Field(default=None, max_length=200)
    diet_vi: str | None = Field(default=None, max_length=120)
    conservation_status: Literal[
        "LC", "NT", "VU", "EN", "CR", "EW", "EX", "DOMESTIC", "MYTHICAL", "UNKNOWN"
    ] = "UNKNOWN"
    is_vietnam_endemic: bool = True
    is_curated: bool = True
    short_description_vi: str | None = Field(default=None, max_length=1000)
    fun_fact_vi: str | None = Field(default=None, max_length=500)
    primary_image_url: str | None = Field(default=None, max_length=1000)
    regional_aliases: list[AdminRegionalAliasIn] = Field(default_factory=list)


class AdminAnimalUpdateRequest(BaseModel):
    canonical_name_vi: str | None = Field(default=None, min_length=1, max_length=200)
    english_name: str | None = Field(default=None, max_length=200)
    scientific_name: str | None = Field(default=None, max_length=200)
    entity_type: (
        Literal["extant_animal", "extinct_animal", "mythical_creature", "generic_group"] | None
    ) = None
    taxonomy_class_vi: str | None = Field(default=None, max_length=120)
    habitat_vi: str | None = Field(default=None, max_length=200)
    diet_vi: str | None = Field(default=None, max_length=120)
    conservation_status: (
        Literal["LC", "NT", "VU", "EN", "CR", "EW", "EX", "DOMESTIC", "MYTHICAL", "UNKNOWN"]
        | None
    ) = None
    is_vietnam_endemic: bool | None = None
    is_curated: bool | None = None
    short_description_vi: str | None = Field(default=None, max_length=1000)
    fun_fact_vi: str | None = Field(default=None, max_length=500)
    primary_image_url: str | None = Field(default=None, max_length=1000)
    pinned_media_id: str | None = Field(default=None, max_length=64)
    regional_aliases: list[AdminRegionalAliasIn] | None = None


class AdminActionResponse(BaseModel):
    ok: bool = True
    message_vi: str
    invalidated_keys: int = 0
