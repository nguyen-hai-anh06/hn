import re
import uuid
from datetime import UTC, datetime

from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import BadRequestError, NotFoundError
from app.core.redis import delete_key
from app.db.models import Animal, AnimalAlias, AnimalMedia, AnimalReport, User
from app.schemas.v2 import (
    AdminActionResponse,
    AdminAnimalCreateRequest,
    AdminAnimalDetailResponse,
    AdminAnimalListResponse,
    AdminAnimalMediaOut,
    AdminAnimalSummaryOut,
    AdminAnimalUpdateRequest,
    AdminRegionalAliasIn,
    AdminReportListResponse,
    AdminReportOut,
    AnimalReportCreateRequest,
    AnimalReportCreateResponse,
)
from app.services.normalizer import normalize_query, normalize_text


def _slugify(value: str) -> str:
    folded = normalize_text(value)
    slug = re.sub(r"[^a-z0-9]+", "-", folded).strip("-")
    return slug[:150] or f"animal-{uuid.uuid4().hex[:8]}"


async def invalidate_animal_cache(
    redis: Redis | None,
    animal: Animal,
    extra_terms: list[str] | None = None,
) -> int:
    """Xóa toàn bộ khóa Redis liên quan (hn:animal, hn:lookup, hn:suggest, hn:featured)."""
    if redis is None:
        return 0

    keys_to_delete: set[str] = {f"hn:animal:{animal.slug}"}
    for limit in (6, 8, 10, 12):
        keys_to_delete.add(f"hn:featured:vn:{limit}")

    candidate_terms: set[str] = {
        animal.slug.replace("-", " "),
        animal.canonical_name_vi,
        animal.english_name or "",
        animal.scientific_name or "",
        *(extra_terms or []),
        *(alias.alias_text for alias in animal.aliases),
        *(alias.alias_normalized for alias in animal.aliases),
    }

    for term in candidate_terms:
        norm = normalize_query(term)
        raw_norm = normalize_text(term)
        for q in (norm, raw_norm):
            if not q:
                continue
            for lang in ("auto", "vi", "en"):
                keys_to_delete.add(f"hn:lookup:{lang}:{q}")

    removed = 0
    for key in keys_to_delete:
        if await delete_key(redis, key):
            removed += 1

    # Xóa cache suggest & mọi lookup key có thể còn tồn đọng
    if hasattr(redis, "scan_iter"):
        try:
            for pattern in ("hn:suggest:*", "hn:lookup:*"):
                batch: list[str] = []
                async for matched_key in redis.scan_iter(match=pattern, count=200):
                    if pattern == "hn:suggest:*" or any(
                        normalize_text(t) in matched_key
                        for t in (animal.slug.replace("-", " "), animal.canonical_name_vi)
                        if normalize_text(t)
                    ):
                        batch.append(matched_key)
                for key in batch:
                    if await delete_key(redis, key):
                        removed += 1
        except RedisError:
            pass

    return removed


async def create_animal_report(
    db: AsyncSession,
    slug: str,
    payload: AnimalReportCreateRequest,
    reporter: User | None = None,
) -> AnimalReportCreateResponse:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        raise NotFoundError(f'Không tìm thấy loài vật "{slug}".')

    report = AnimalReport(
        animal_id=animal.id,
        reporter_user_id=reporter.id if reporter else None,
        reason=payload.reason,
        note=payload.note.strip() if payload.note else None,
        status="open",
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)

    return AnimalReportCreateResponse(
        id=str(report.id),
        slug=animal.slug,
        status=report.status,
        message_vi="Cảm ơn bạn đã báo lỗi! Đội ngũ biên tập sẽ kiểm tra và cập nhật sớm nhất.",
    )


async def list_reports(
    db: AsyncSession,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> AdminReportListResponse:
    base_stmt = select(AnimalReport)
    count_stmt = select(func.count(AnimalReport.id))
    if status_filter:
        base_stmt = base_stmt.where(AnimalReport.status == status_filter)
        count_stmt = count_stmt.where(AnimalReport.status == status_filter)

    total = int((await db.execute(count_stmt)).scalar_one() or 0)
    rows = list(
        (
            await db.execute(
                base_stmt.order_by(desc(AnimalReport.created_at)).offset(offset).limit(limit)
            )
        )
        .scalars()
        .all()
    )

    reporter_ids = {r.reporter_user_id for r in rows if r.reporter_user_id}
    emails_map: dict[uuid.UUID, str] = {}
    if reporter_ids:
        user_rows = (
            await db.execute(select(User.id, User.email).where(User.id.in_(reporter_ids)))
        ).all()
        emails_map = {row[0]: row[1] for row in user_rows}

    items = [
        AdminReportOut(
            id=str(r.id),
            animal_slug=r.animal.slug if r.animal else "",
            animal_name_vi=r.animal.canonical_name_vi if r.animal else "",
            reason=r.reason,
            note=r.note,
            status=r.status,
            reporter_email=emails_map.get(r.reporter_user_id) if r.reporter_user_id else None,
            created_at=r.created_at,
            resolved_at=r.resolved_at,
        )
        for r in rows
    ]
    return AdminReportListResponse(items=items, total=total)


async def update_report_status(
    db: AsyncSession,
    report_id: str,
    new_status: str,
    admin_user: User,
) -> AdminActionResponse:
    try:
        parsed_id = uuid.UUID(report_id)
    except ValueError as exc:
        raise BadRequestError("Mã báo lỗi không hợp lệ.") from exc

    report = (
        await db.execute(select(AnimalReport).where(AnimalReport.id == parsed_id))
    ).scalar_one_or_none()
    if report is None:
        raise NotFoundError("Không tìm thấy báo lỗi.")

    report.status = new_status
    if new_status in {"resolved", "dismissed"}:
        report.resolved_by_user_id = admin_user.id
        report.resolved_at = datetime.now(UTC)
    else:
        report.resolved_by_user_id = None
        report.resolved_at = None

    await db.commit()
    return AdminActionResponse(
        ok=True,
        message_vi=f"Đã cập nhật trạng thái báo lỗi thành {new_status}.",
    )


async def list_animals_admin(
    db: AsyncSession,
    q: str | None = None,
    limit: int = 30,
    offset: int = 0,
) -> AdminAnimalListResponse:
    base_stmt = select(Animal)
    count_stmt = select(func.count(Animal.id))
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        cond = or_(
            Animal.canonical_name_vi.ilike(pattern),
            Animal.slug.ilike(pattern),
            Animal.english_name.ilike(pattern),
            Animal.scientific_name.ilike(pattern),
        )
        base_stmt = base_stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int((await db.execute(count_stmt)).scalar_one() or 0)
    animals = list(
        (
            await db.execute(
                base_stmt.order_by(Animal.is_curated.desc(), desc(Animal.search_count))
                .offset(offset)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )

    animal_ids = [a.id for a in animals]
    open_counts: dict[uuid.UUID, int] = {}
    if animal_ids:
        count_rows = (
            await db.execute(
                select(AnimalReport.animal_id, func.count(AnimalReport.id))
                .where(AnimalReport.animal_id.in_(animal_ids), AnimalReport.status == "open")
                .group_by(AnimalReport.animal_id)
            )
        ).all()
        open_counts = {row[0]: int(row[1]) for row in count_rows}

    return AdminAnimalListResponse(
        items=[
            AdminAnimalSummaryOut(
                id=str(a.id),
                slug=a.slug,
                canonical_name_vi=a.canonical_name_vi,
                english_name=a.english_name,
                scientific_name=a.scientific_name,
                entity_type=a.entity_type,
                conservation_status=a.conservation_status,
                is_vietnam_endemic=a.is_vietnam_endemic,
                is_curated=a.is_curated,
                primary_image_url=a.primary_image_url,
                open_reports_count=open_counts.get(a.id, 0),
                search_count=a.search_count,
            )
            for a in animals
        ],
        total=total,
    )


def _to_admin_detail(animal: Animal) -> AdminAnimalDetailResponse:
    aliases_out: list[AdminRegionalAliasIn] = []
    seen_alias: set[tuple[str, str]] = set()
    for alias in animal.aliases:
        if alias.lang != "vi":
            continue
        key = (alias.alias_text.lower(), alias.region)
        if key in seen_alias:
            continue
        seen_alias.add(key)
        region_val = (
            alias.region
            if alias.region in {"north", "central", "south", "standard"}
            else "standard"
        )
        aliases_out.append(
            AdminRegionalAliasIn(
                text=alias.alias_text,
                region=region_val,  # type: ignore[arg-type]
            )
        )

    media_out = [
        AdminAnimalMediaOut(
            id=str(m.id),
            media_type=m.media_type,
            url=m.url,
            thumbnail_url=m.thumbnail_url,
            source_name=m.source_name,
            license=m.license,
            sort_order=m.sort_order,
            is_verified=m.is_verified,
        )
        for m in sorted(animal.media, key=lambda x: x.sort_order)
    ]

    return AdminAnimalDetailResponse(
        id=str(animal.id),
        slug=animal.slug,
        canonical_name_vi=animal.canonical_name_vi,
        english_name=animal.english_name,
        scientific_name=animal.scientific_name,
        entity_type=animal.entity_type,
        taxonomy_class_vi=animal.taxonomy_class_vi,
        habitat_vi=animal.habitat_vi,
        diet_vi=animal.diet_vi,
        conservation_status=animal.conservation_status,
        is_vietnam_endemic=animal.is_vietnam_endemic,
        is_curated=animal.is_curated,
        short_description_vi=animal.short_description_vi,
        fun_fact_vi=animal.fun_fact_vi,
        primary_image_url=animal.primary_image_url,
        regional_aliases=aliases_out,
        media=media_out,
    )


async def get_animal_admin(db: AsyncSession, slug: str) -> AdminAnimalDetailResponse:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        raise NotFoundError(f'Không tìm thấy loài vật "{slug}".')
    return _to_admin_detail(animal)


def _rebuild_animal_aliases(
    animal: Animal,
    regional_aliases: list[AdminRegionalAliasIn] | None,
) -> None:
    if regional_aliases is None:
        return
    desired: dict[tuple[str, str], tuple[str, str, bool]] = {}

    def _add(text_val: str, region: str, lang: str, is_primary: bool) -> None:
        norm = normalize_query(text_val) or normalize_text(text_val)
        if not norm:
            return
        key = (norm, region)
        if key not in desired:
            desired[key] = (text_val.strip(), lang, is_primary)

    _add(animal.canonical_name_vi, "standard", "vi", True)
    if animal.english_name:
        _add(animal.english_name, "standard", "en", False)
    for alias in regional_aliases:
        _add(alias.text, alias.region, "vi", False)

    animal.aliases.clear()
    for (norm, region), (text_val, lang, is_primary) in desired.items():
        animal.aliases.append(
            AnimalAlias(
                alias_text=text_val[:200],
                alias_normalized=norm[:200],
                lang=lang,
                region=region,
                is_primary=is_primary,
            )
        )


async def create_animal_admin(
    db: AsyncSession,
    payload: AdminAnimalCreateRequest,
    redis: Redis | None = None,
) -> AdminAnimalDetailResponse:
    slug = _slugify(payload.slug or payload.canonical_name_vi)
    exists = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if exists is not None:
        raise BadRequestError(f'Loài với slug "{slug}" đã tồn tại.')

    animal = Animal(
        slug=slug,
        canonical_name_vi=payload.canonical_name_vi.strip(),
        english_name=payload.english_name.strip() if payload.english_name else None,
        scientific_name=payload.scientific_name.strip() if payload.scientific_name else None,
        entity_type=payload.entity_type,
        taxonomy_class_vi=payload.taxonomy_class_vi.strip() if payload.taxonomy_class_vi else None,
        habitat_vi=payload.habitat_vi.strip() if payload.habitat_vi else None,
        diet_vi=payload.diet_vi.strip() if payload.diet_vi else None,
        conservation_status=payload.conservation_status,
        is_vietnam_endemic=payload.is_vietnam_endemic,
        is_curated=payload.is_curated,
        short_description_vi=payload.short_description_vi,
        fun_fact_vi=payload.fun_fact_vi,
        primary_image_url=payload.primary_image_url.strip() if payload.primary_image_url else None,
        source_provider="admin_cms",
    )
    _rebuild_animal_aliases(animal, payload.regional_aliases)

    if animal.primary_image_url:
        animal.media.append(
            AnimalMedia(
                media_type="image",
                url=animal.primary_image_url,
                thumbnail_url=animal.primary_image_url,
                caption_vi=animal.canonical_name_vi,
                source_name="admin_cms",
                sort_order=0,
                is_verified=True,
            )
        )

    db.add(animal)
    await db.commit()
    await db.refresh(animal)
    await invalidate_animal_cache(redis, animal)
    return _to_admin_detail(animal)


async def update_animal_admin(
    db: AsyncSession,
    slug: str,
    payload: AdminAnimalUpdateRequest,
    redis: Redis | None = None,
) -> tuple[AdminAnimalDetailResponse, int]:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        raise NotFoundError(f'Không tìm thấy loài vật "{slug}".')

    extra_terms = [
        animal.canonical_name_vi,
        animal.english_name or "",
        *(a.alias_text for a in animal.aliases),
    ]

    for field in (
        "canonical_name_vi",
        "english_name",
        "scientific_name",
        "entity_type",
        "taxonomy_class_vi",
        "habitat_vi",
        "diet_vi",
        "conservation_status",
        "is_vietnam_endemic",
        "is_curated",
        "short_description_vi",
        "fun_fact_vi",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(animal, field, val.strip() if isinstance(val, str) else val)

    if payload.regional_aliases is not None:
        _rebuild_animal_aliases(animal, payload.regional_aliases)

    if payload.pinned_media_id:
        pinned = next((m for m in animal.media if str(m.id) == payload.pinned_media_id), None)
        if pinned is None:
            raise NotFoundError("Không tìm thấy media để ghim ảnh chính.")
        pinned.is_verified = True
        pinned.sort_order = 0
        next_order = 1
        for m in sorted(animal.media, key=lambda x: x.sort_order):
            if m.id != pinned.id:
                m.sort_order = next_order
                next_order += 1
        animal.primary_image_url = pinned.url
    elif payload.primary_image_url is not None:
        new_url = payload.primary_image_url.strip()
        if new_url:
            animal.primary_image_url = new_url
            existing_media = next(
                (m for m in animal.media if m.media_type == "image" and m.url == new_url),
                None,
            )
            if existing_media is None:
                for m in animal.media:
                    m.sort_order += 1
                animal.media.insert(
                    0,
                    AnimalMedia(
                        media_type="image",
                        url=new_url,
                        thumbnail_url=new_url,
                        caption_vi=animal.canonical_name_vi,
                        source_name="admin_cms",
                        sort_order=0,
                        is_verified=True,
                    ),
                )
            else:
                existing_media.is_verified = True
                existing_media.sort_order = 0

    await db.commit()
    await db.refresh(animal)
    invalidated = await invalidate_animal_cache(redis, animal, extra_terms=extra_terms)
    return _to_admin_detail(animal), invalidated
