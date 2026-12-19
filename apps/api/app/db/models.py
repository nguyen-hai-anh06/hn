import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    """Base class cho tất cả SQLAlchemy ORM models."""


class Animal(Base):
    """Thực thể loài vật (hiện tồn, tuyệt chủng, thần thoại hoặc nhóm loài chung)."""

    __tablename__ = "animals"
    __table_args__ = (
        Index(
            "uq_animals_scientific_name",
            text("lower(scientific_name)"),
            unique=True,
            postgresql_where=text("scientific_name IS NOT NULL"),
        ),
        Index(
            "idx_animals_featured",
            "is_vietnam_endemic",
            "is_curated",
            text("search_count DESC"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    slug: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    canonical_name_vi: Mapped[str] = mapped_column(String(200), nullable=False)
    english_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    scientific_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    entity_type: Mapped[str] = mapped_column(String(32), nullable=False)
    taxonomy_class_vi: Mapped[str | None] = mapped_column(String(120), nullable=True)
    habitat_vi: Mapped[str | None] = mapped_column(String(200), nullable=True)
    diet_vi: Mapped[str | None] = mapped_column(String(120), nullable=True)
    conservation_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="UNKNOWN", server_default="UNKNOWN"
    )
    is_vietnam_endemic: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    short_description_vi: Mapped[str | None] = mapped_column(Text, nullable=True)
    fun_fact_vi: Mapped[str | None] = mapped_column(Text, nullable=True)
    primary_image_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_curated: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    source_provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    search_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    aliases: Mapped[list["AnimalAlias"]] = relationship(
        back_populates="animal",
        cascade="all, delete-orphan",
        lazy="selectin",
    )
    media: Mapped[list["AnimalMedia"]] = relationship(
        back_populates="animal",
        cascade="all, delete-orphan",
        order_by="AnimalMedia.sort_order",
        lazy="selectin",
    )
    relations: Mapped[list["AnimalRelation"]] = relationship(
        foreign_keys="AnimalRelation.animal_id",
        back_populates="animal",
        cascade="all, delete-orphan",
        lazy="selectin",
    )


class AnimalAlias(Base):
    """Các tên gọi (Tiếng Việt chuẩn, phương ngữ Bắc–Trung–Nam, Tiếng Anh, khoa học)."""

    __tablename__ = "animal_aliases"
    __table_args__ = (
        UniqueConstraint(
            "animal_id",
            "alias_normalized",
            "region",
            name="uq_animal_aliases_animal_norm_region",
        ),
        Index(
            "idx_animal_aliases_norm_trgm",
            "alias_normalized",
            postgresql_using="gin",
            postgresql_ops={"alias_normalized": "gin_trgm_ops"},
        ),
        Index(
            "idx_animal_aliases_norm_prefix",
            "alias_normalized",
            postgresql_ops={"alias_normalized": "text_pattern_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        nullable=False,
    )
    alias_text: Mapped[str] = mapped_column(String(200), nullable=False)
    alias_normalized: Mapped[str] = mapped_column(String(200), nullable=False)
    lang: Mapped[str] = mapped_column(String(16), nullable=False)
    region: Mapped[str] = mapped_column(
        String(16), nullable=False, default="standard", server_default="standard"
    )
    is_primary: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )

    animal: Mapped["Animal"] = relationship(back_populates="aliases")


class AnimalMedia(Base):
    """Hình ảnh và âm thanh tiếng kêu của loài vật kèm thông tin bản quyền."""

    __tablename__ = "animal_media"
    __table_args__ = (
        UniqueConstraint("animal_id", "media_type", "url", name="uq_animal_media_unique_url"),
        Index(
            "idx_animal_media_lookup",
            "animal_id",
            "media_type",
            "is_verified",
            "sort_order",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        nullable=False,
    )
    media_type: Mapped[str] = mapped_column(String(16), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    thumbnail_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    caption_vi: Mapped[str | None] = mapped_column(String(300), nullable=True)
    author: Mapped[str | None] = mapped_column(String(200), nullable=True)
    license: Mapped[str | None] = mapped_column(String(100), nullable=True)
    source_name: Mapped[str] = mapped_column(String(64), nullable=False)
    source_page_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sort_order: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    is_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    last_checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    animal: Mapped["Animal"] = relationship(back_populates="media")


class AnimalRelation(Base):
    """Liên kết nhóm loài chung tới loài cụ thể hoặc loài họ hàng."""

    __tablename__ = "animal_relations"

    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        primary_key=True,
    )
    related_animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        primary_key=True,
    )
    relation_type: Mapped[str] = mapped_column(String(32), nullable=False)

    animal: Mapped["Animal"] = relationship(
        foreign_keys=[animal_id],
        back_populates="relations",
    )
    related_animal: Mapped["Animal"] = relationship(
        foreign_keys=[related_animal_id],
        lazy="selectin",
    )


class LookupLog(Base):
    """Nhật ký tra cứu ẩn danh phục vụ phân tích hiệu năng & tỷ lệ trúng cache."""

    __tablename__ = "lookup_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    raw_query: Mapped[str] = mapped_column(String(200), nullable=False)
    normalized_query: Mapped[str] = mapped_column(String(200), nullable=False)
    detected_lang: Mapped[str | None] = mapped_column(String(16), nullable=True)
    input_method: Mapped[str] = mapped_column(
        String(32), nullable=False, default="text", server_default="text"
    )
    matched_animal_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="SET NULL"),
        nullable=True,
    )
    result_type: Mapped[str] = mapped_column(String(32), nullable=False)
    cache_hit: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    latency_ms: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class User(Base):
    """Tài khoản người dùng tùy chọn (Magic Link / Google OAuth) & phân quyền Admin."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(
        String(24), nullable=False, default="user", server_default="user"
    )
    auth_provider: Mapped[str] = mapped_column(
        String(32), nullable=False, default="magic_link", server_default="magic_link"
    )
    google_sub: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MagicLinkToken(Base):
    """Mã đăng nhập một lần gửi qua email (Magic Link)."""

    __tablename__ = "magic_link_tokens"
    __table_args__ = (Index("idx_magic_link_tokens_email", "email"),)

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class UserFavorite(Base):
    """Danh sách loài vật yêu thích đồng bộ đám mây của người dùng."""

    __tablename__ = "user_favorites"
    __table_args__ = (Index("idx_user_favorites_user_saved", "user_id", text("saved_at DESC")),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        primary_key=True,
    )
    saved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    animal: Mapped["Animal"] = relationship(lazy="selectin")


class UserHistory(Base):
    """Lịch sử tra cứu đồng bộ đám mây của người dùng."""

    __tablename__ = "user_history"
    __table_args__ = (Index("idx_user_history_user_viewed", "user_id", text("viewed_at DESC")),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        primary_key=True,
    )
    viewed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    animal: Mapped["Animal"] = relationship(lazy="selectin")


class AnimalReport(Base):
    """Báo lỗi hình ảnh/thông tin do người dùng gửi lên cho Admin CMS."""

    __tablename__ = "animal_reports"
    __table_args__ = (
        Index("idx_animal_reports_status_created", "status", text("created_at DESC")),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )
    animal_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("animals.id", ondelete="CASCADE"),
        nullable=False,
    )
    reporter_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reason: Mapped[str] = mapped_column(String(64), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="open", server_default="open"
    )
    resolved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    animal: Mapped["Animal"] = relationship(lazy="selectin")
