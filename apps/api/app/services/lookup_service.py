import logging
import time
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import BackgroundTasks
from redis.asyncio import Redis
from sqlalchemy import func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import BadRequestError, NotFoundError
from app.core.redis import (
    InProcessSingleflight,
    get_json,
    run_distributed_singleflight,
    set_json,
)
from app.db.models import Animal, AnimalAlias, AnimalMedia, AnimalRelation, LookupLog
from app.db.session import async_session_factory
from app.providers.ai.base import AIProvider
from app.schemas.ai import AnimalResolutionSchema, RegionalAlias
from app.schemas.animal import (
    CONSERVATION_LABELS_VI,
    AnimalAudioOut,
    AnimalBadgesOut,
    AnimalDetailOut,
    AnimalImageOut,
    DisambiguationChipOut,
    FeaturedAnimalItemOut,
    FeaturedAnimalsResponse,
    LookupResponse,
)
from app.services.media_service import MediaService
from app.services.normalizer import normalize_query, normalize_text, to_ascii_slug

logger = logging.getLogger("hn.lookup")

LOOKUP_CACHE_TTL_SECONDS = 86400  # 24 giờ
NEGATIVE_CACHE_TTL_SECONDS = 3600  # 1 giờ cho non_animal
ANIMAL_SLUG_TTL_SECONDS = 86400  # 24 giờ
FEATURED_TTL_SECONDS = 21600  # 6 giờ

_local_singleflight = InProcessSingleflight()


def _animal_load_options() -> tuple[Any, ...]:
    """Tùy chọn eager-load đầy đủ quan hệ để tránh lazy-load trên AsyncSession."""
    return (
        selectinload(Animal.aliases),
        selectinload(Animal.media),
        selectinload(Animal.relations).selectinload(AnimalRelation.related_animal),
    )


def _detect_query_lang(
    raw_query: str,
    animal: Animal,
    source_lang: str,
) -> Literal["vi", "en", "other"]:
    if source_lang in ("vi", "en"):
        return source_lang  # type: ignore[return-value]
    norm = normalize_text(raw_query)
    if animal.english_name and normalize_text(animal.english_name) == norm:
        return "en"
    if animal.scientific_name and normalize_text(animal.scientific_name) == norm:
        return "other"
    for alias in animal.aliases:
        if alias.alias_normalized == norm and alias.lang in ("vi", "en"):
            return alias.lang  # type: ignore[return-value]
    return "vi"


def _build_animal_detail(animal: Animal) -> AnimalDetailOut:
    """Chuyển đổi ORM Animal thành AnimalDetailOut theo đúng API Contract."""
    regional_aliases: list[RegionalAlias] = []
    seen_regional: set[tuple[str, str]] = set()
    for alias in animal.aliases:
        if alias.lang == "vi" and alias.region in ("north", "central", "south"):
            key = (alias.alias_text.lower(), alias.region)
            if key not in seen_regional:
                seen_regional.add(key)
                regional_aliases.append(
                    RegionalAlias(text=alias.alias_text, region=alias.region)  # type: ignore[arg-type]
                )

    images: list[AnimalImageOut] = []
    audio_clips: list[AnimalAudioOut] = []
    for m in sorted(animal.media, key=lambda x: x.sort_order):
        if not m.is_verified:
            continue
        if m.media_type == "image":
            images.append(
                AnimalImageOut(
                    url=m.url,
                    thumbnail_url=m.thumbnail_url,
                    caption_vi=m.caption_vi,
                    author=m.author,
                    license=m.license,
                    source_name=m.source_name,
                    source_page_url=m.source_page_url,
                )
            )
        elif m.media_type == "audio":
            audio_clips.append(
                AnimalAudioOut(
                    url=m.url,
                    caption_vi=m.caption_vi,
                    author=m.author,
                    license=m.license,
                    source_name=m.source_name,
                    source_page_url=m.source_page_url,
                )
            )

    disambiguation_chips: list[DisambiguationChipOut] = []
    for rel in animal.relations:
        rel_animal = rel.related_animal
        if rel_animal is not None:
            disambiguation_chips.append(
                DisambiguationChipOut(
                    slug=rel_animal.slug,
                    canonical_name_vi=rel_animal.canonical_name_vi,
                    english_name=rel_animal.english_name,
                    thumbnail_url=rel_animal.primary_image_url,
                )
            )

    status_code = animal.conservation_status or "UNKNOWN"
    badges = AnimalBadgesOut(
        taxonomy_class_vi=animal.taxonomy_class_vi,
        habitat_vi=animal.habitat_vi,
        diet_vi=animal.diet_vi,
        conservation_status=status_code,  # type: ignore[arg-type]
        conservation_label_vi=CONSERVATION_LABELS_VI.get(status_code, "Chưa xác định"),
        is_vietnam_endemic=animal.is_vietnam_endemic,
    )

    return AnimalDetailOut(
        id=str(animal.id),
        slug=animal.slug,
        canonical_name_vi=animal.canonical_name_vi,
        english_name=animal.english_name,
        scientific_name=animal.scientific_name,
        entity_type=animal.entity_type,  # type: ignore[arg-type]
        regional_aliases=regional_aliases,
        short_description_vi=animal.short_description_vi,
        fun_fact_vi=animal.fun_fact_vi,
        badges=badges,
        images=images,
        audio_clips=audio_clips,
        disambiguation_chips=disambiguation_chips,
    )


async def _write_lookup_log_safe(
    raw_query: str,
    normalized_query: str,
    detected_lang: str,
    input_method: str,
    matched_animal_id: str | None,
    result_type: str,
    cache_hit: bool,
    latency_ms: int,
) -> None:
    """Ghi log tra cứu ẩn danh bằng session riêng sau khi trả response."""
    try:
        async with async_session_factory() as log_session:
            async with log_session.begin():
                log_session.add(
                    LookupLog(
                        raw_query=raw_query[:200],
                        normalized_query=normalized_query[:200],
                        detected_lang=detected_lang,
                        input_method=input_method,
                        matched_animal_id=(
                            uuid.UUID(matched_animal_id) if matched_animal_id else None
                        ),
                        result_type=result_type,
                        cache_hit=cache_hit,
                        latency_ms=latency_ms,
                    )
                )
    except Exception as exc:
        logger.debug("Skipping lookup_logs write: %s", exc)


class AnimalLookupService:
    """Điều phối luồng tra cứu loài vật lai: Redis -> PostgreSQL -> Singleflight AI + Media."""

    def __init__(
        self,
        ai_provider: AIProvider,
        media_service: MediaService,
    ) -> None:
        self._ai = ai_provider
        self._media = media_service

    def _schedule_log(
        self,
        background_tasks: BackgroundTasks | None,
        raw_query: str,
        norm_q: str,
        response: LookupResponse,
        input_method: str,
        start_time: float,
    ) -> None:
        if background_tasks is None:
            return
        latency_ms = max(1, int((time.perf_counter() - start_time) * 1000))
        matched_id = response.animal.id if response.animal else None
        background_tasks.add_task(
            _write_lookup_log_safe,
            raw_query=raw_query,
            normalized_query=norm_q,
            detected_lang=response.detected_lang,
            input_method=input_method,
            matched_animal_id=matched_id,
            result_type=response.result_type,
            cache_hit=response.cache_hit,
            latency_ms=latency_ms,
        )

    async def _find_animal_in_db(
        self,
        db: AsyncSession,
        norm_q: str,
        raw_norm: str,
    ) -> Animal | None:
        """Tìm loài vật trong PostgreSQL theo exact alias hoặc fuzzy trigram >= 0.72."""
        exact_targets = [norm_q] if norm_q == raw_norm else [norm_q, raw_norm]
        exact_stmt = (
            select(Animal)
            .options(*_animal_load_options())
            .join(AnimalAlias, AnimalAlias.animal_id == Animal.id)
            .where(AnimalAlias.alias_normalized.in_(exact_targets))
            .order_by(
                AnimalAlias.is_primary.desc(),
                Animal.is_curated.desc(),
                Animal.search_count.desc(),
            )
            .limit(1)
        )
        animal = (await db.execute(exact_stmt)).scalar_one_or_none()
        if animal is not None:
            return animal

        if len(norm_q) < 3:
            return None

        sim_expr = func.similarity(AnimalAlias.alias_normalized, literal(norm_q))
        fuzzy_stmt = (
            select(Animal)
            .options(*_animal_load_options())
            .join(AnimalAlias, AnimalAlias.animal_id == Animal.id)
            .where(sim_expr >= 0.72)
            .order_by(
                sim_expr.desc(),
                Animal.is_curated.desc(),
                Animal.search_count.desc(),
            )
            .limit(1)
        )
        return (await db.execute(fuzzy_stmt)).scalar_one_or_none()

    async def _reload_animal_by_id(
        self,
        db: AsyncSession,
        animal_id: uuid.UUID,
    ) -> Animal | None:
        stmt = (
            select(Animal)
            .options(*_animal_load_options())
            .where(Animal.id == animal_id)
            .execution_options(populate_existing=True)
        )
        return (await db.execute(stmt)).scalar_one_or_none()

    async def _get_featured_chips(
        self,
        db: AsyncSession,
        limit: int = 4,
    ) -> list[DisambiguationChipOut]:
        stmt = (
            select(Animal)
            .where(Animal.entity_type == "extant_animal", Animal.primary_image_url.is_not(None))
            .order_by(
                Animal.is_vietnam_endemic.desc(),
                Animal.is_curated.desc(),
                Animal.search_count.desc(),
            )
            .limit(limit)
        )
        animals = (await db.execute(stmt)).scalars().all()
        return [
            DisambiguationChipOut(
                slug=a.slug,
                canonical_name_vi=a.canonical_name_vi,
                english_name=a.english_name,
                thumbnail_url=a.primary_image_url,
            )
            for a in animals
        ]

    async def _ensure_alias(
        self,
        db: AsyncSession,
        animal_id: uuid.UUID,
        alias_text: str,
        lang: str,
        region: str = "standard",
        is_primary: bool = False,
    ) -> None:
        norm = normalize_text(alias_text)
        if not norm:
            return
        existing = (
            await db.execute(
                select(AnimalAlias).where(
                    AnimalAlias.animal_id == animal_id,
                    AnimalAlias.alias_normalized == norm,
                    AnimalAlias.region == region,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                AnimalAlias(
                    animal_id=animal_id,
                    alias_text=alias_text.strip(),
                    alias_normalized=norm,
                    lang=lang,
                    region=region,
                    is_primary=is_primary,
                )
            )

    async def _resolve_disambiguation_chips(
        self,
        db: AsyncSession,
        names_vi: list[str],
    ) -> list[tuple[Animal, str]]:
        """Tìm các loài có sẵn trong DB khớp với gợi ý của nhóm loài chung."""
        if not names_vi:
            return []
        norms = [normalize_query(n) for n in names_vi if normalize_query(n)]
        if not norms:
            return []
        stmt = (
            select(Animal)
            .join(AnimalAlias, AnimalAlias.animal_id == Animal.id)
            .where(
                AnimalAlias.alias_normalized.in_(norms),
                Animal.entity_type != "generic_group",
            )
            .limit(6)
        )
        found = (await db.execute(stmt)).scalars().all()
        seen: set[uuid.UUID] = set()
        unique: list[tuple[Animal, str]] = []
        for a in found:
            if a.id not in seen:
                seen.add(a.id)
                unique.append((a, "example_species"))
        return unique

    async def _persist_ai_resolution(
        self,
        db: AsyncSession,
        ai_res: AnimalResolutionSchema,
        raw_query: str,
        norm_q: str,
        raw_norm: str,
    ) -> Animal:
        canonical_vi = (ai_res.canonical_name_vi or raw_query).strip()
        base_slug = to_ascii_slug(ai_res.slug or canonical_vi or norm_q)
        if not base_slug:
            base_slug = f"animal-{uuid.uuid4().hex[:8]}"

        # Kiểm tra chống trùng theo slug hoặc scientific_name
        filters = [Animal.slug == base_slug]
        if ai_res.scientific_name:
            filters.append(func.lower(Animal.scientific_name) == ai_res.scientific_name.lower())
        existing = (
            await db.execute(
                select(Animal)
                .options(*_animal_load_options())
                .where(or_(*filters))
                .limit(1)
            )
        ).scalar_one_or_none()

        if existing is not None:
            await self._ensure_alias(
                db,
                existing.id,
                raw_query,
                lang=ai_res.detected_lang,
                region="standard",
                is_primary=False,
            )
            if norm_q != raw_norm:
                await self._ensure_alias(
                    db,
                    existing.id,
                    norm_q,
                    lang=ai_res.detected_lang,
                    region="standard",
                    is_primary=False,
                )
            for ra in ai_res.regional_aliases:
                await self._ensure_alias(db, existing.id, ra.text, lang="vi", region=ra.region)
            existing.search_count += 1
            await db.commit()
            reloaded = await self._reload_animal_by_id(db, existing.id)
            return reloaded if reloaded is not None else existing

        # Loài hoàn toàn mới: thu thập ảnh và âm thanh song song
        collected = await self._media.collect_for_animal(
            slug=base_slug,
            canonical_name_vi=canonical_vi,
            english_name=ai_res.english_name,
            scientific_name=ai_res.scientific_name,
            search_terms=ai_res.wikimedia_search_terms,
            include_audio=(ai_res.entity_type != "mythical_creature"),
        )
        primary_img = collected.images[0].url if collected.images else None

        animal = Animal(
            slug=base_slug,
            canonical_name_vi=canonical_vi,
            english_name=ai_res.english_name,
            scientific_name=ai_res.scientific_name,
            entity_type=ai_res.entity_type,
            taxonomy_class_vi=ai_res.taxonomy_class_vi,
            habitat_vi=ai_res.habitat_vi,
            diet_vi=ai_res.diet_vi,
            conservation_status=ai_res.conservation_status,
            is_vietnam_endemic=ai_res.is_vietnam_endemic,
            short_description_vi=ai_res.short_description_vi,
            fun_fact_vi=ai_res.fun_fact_vi,
            primary_image_url=primary_img,
            is_curated=False,
            source_provider="gemini",
            search_count=1,
        )
        db.add(animal)
        await db.flush()

        # Chuẩn bị danh sách aliases khử trùng theo (alias_normalized, region)
        alias_candidates: list[tuple[str, str, str, bool]] = [
            (canonical_vi, "vi", "standard", True),
            (raw_query, ai_res.detected_lang, "standard", False),
        ]
        if norm_q != raw_norm:
            alias_candidates.append((norm_q, ai_res.detected_lang, "standard", False))
        if ai_res.english_name:
            alias_candidates.append((ai_res.english_name, "en", "standard", False))
        if ai_res.scientific_name:
            alias_candidates.append((ai_res.scientific_name, "scientific", "standard", False))
        for ra in ai_res.regional_aliases:
            alias_candidates.append((ra.text, "vi", ra.region, False))

        seen_aliases: set[tuple[str, str]] = set()
        for text_val, lang_val, region_val, primary_flag in alias_candidates:
            norm_val = normalize_text(text_val)
            if not norm_val:
                continue
            key = (norm_val, region_val)
            if key in seen_aliases:
                continue
            seen_aliases.add(key)
            db.add(
                AnimalAlias(
                    animal_id=animal.id,
                    alias_text=text_val.strip(),
                    alias_normalized=norm_val,
                    lang=lang_val,
                    region=region_val,
                    is_primary=primary_flag,
                )
            )

        now = datetime.now(UTC)
        seen_media: set[tuple[str, str]] = set()
        for item in [*collected.images, *collected.audio_clips]:
            m_key = (item.media_type, item.url)
            if m_key in seen_media:
                continue
            seen_media.add(m_key)
            db.add(
                AnimalMedia(
                    animal_id=animal.id,
                    media_type=item.media_type,
                    url=item.url,
                    thumbnail_url=item.thumbnail_url,
                    caption_vi=item.caption_vi,
                    author=item.author,
                    license=item.license,
                    source_name=item.source_name,
                    source_page_url=item.source_page_url,
                    width=item.width,
                    height=item.height,
                    sort_order=item.sort_order,
                    is_verified=True,
                    last_checked_at=now,
                )
            )

        if ai_res.entity_type == "generic_group" and ai_res.disambiguation_suggestions_vi:
            linked = await self._resolve_disambiguation_chips(
                db, ai_res.disambiguation_suggestions_vi
            )
            for rel_animal, rel_type in linked:
                if rel_animal.id != animal.id:
                    db.add(
                        AnimalRelation(
                            animal_id=animal.id,
                            related_animal_id=rel_animal.id,
                            relation_type=rel_type,
                        )
                    )

        await db.commit()
        reloaded = await self._reload_animal_by_id(db, animal.id)
        return reloaded if reloaded is not None else animal

    async def lookup(
        self,
        db: AsyncSession,
        redis: Redis | None,
        query: str,
        source_lang: Literal["auto", "vi", "en"] = "auto",
        input_method: str = "text",
        background_tasks: BackgroundTasks | None = None,
    ) -> LookupResponse:
        start_time = time.perf_counter()
        raw_query = " ".join(query.strip().split())
        raw_norm = normalize_text(raw_query)
        norm_q = normalize_query(raw_query)

        if not norm_q:
            raise BadRequestError("Vui lòng nhập tên loài vật hợp lệ.")

        cache_key = f"hn:lookup:{source_lang}:{norm_q}"

        # 1. Fast-Path: Redis Cache
        cached_payload = await get_json(redis, cache_key)
        if isinstance(cached_payload, dict):
            resp = LookupResponse.model_validate(cached_payload)
            resp.cache_hit = True
            resp.query = raw_query
            self._schedule_log(background_tasks, raw_query, norm_q, resp, input_method, start_time)
            return resp

        # 2. Fast-Path: PostgreSQL exact / fuzzy
        db_animal = await self._find_animal_in_db(db, norm_q, raw_norm)
        if db_animal is not None:
            detail = _build_animal_detail(db_animal)
            detected = _detect_query_lang(raw_query, db_animal, source_lang)
            db_animal.search_count += 1
            await db.commit()
            resp = LookupResponse(
                result_type=db_animal.entity_type,  # type: ignore[arg-type]
                query=raw_query,
                detected_lang=detected,
                cache_hit=False,
                animal=detail,
            )
            await set_json(redis, cache_key, resp.model_dump(), LOOKUP_CACHE_TTL_SECONDS)
            await set_json(
                redis, f"hn:animal:{db_animal.slug}", detail.model_dump(), ANIMAL_SLUG_TTL_SECONDS
            )
            self._schedule_log(background_tasks, raw_query, norm_q, resp, input_method, start_time)
            return resp

        # 3. Cold-Path: Singleflight Lock -> Gemini AI -> Media -> PostgreSQL + Redis
        lock_key = f"hn:lock:lookup:{norm_q}"

        async def _check_cache_again() -> LookupResponse | None:
            rechecked = await get_json(redis, cache_key)
            if isinstance(rechecked, dict):
                r = LookupResponse.model_validate(rechecked)
                r.cache_hit = True
                r.query = raw_query
                return r
            return None

        async def _produce_cold_lookup() -> LookupResponse:
            ai_res = await self._ai.resolve_animal(raw_query, source_lang=source_lang)

            if ai_res.entity_type == "non_animal":
                featured_chips = await self._get_featured_chips(db, limit=4)
                message_vi = ai_res.rejection_message_vi or (
                    f'"{raw_query}" không phải là tên một loài vật. '
                    "Bạn thử nhập tên loài vật như Sao la, Hổ Đông Dương hoặc Cá lóc nhé!"
                )
                neg_resp = LookupResponse(
                    result_type="non_animal",
                    query=raw_query,
                    detected_lang=ai_res.detected_lang,
                    cache_hit=False,
                    animal=None,
                    message_vi=message_vi,
                    suggestions=featured_chips,
                )
                await set_json(
                    redis, cache_key, neg_resp.model_dump(), NEGATIVE_CACHE_TTL_SECONDS
                )
                return neg_resp

            saved_animal = await self._persist_ai_resolution(
                db=db,
                ai_res=ai_res,
                raw_query=raw_query,
                norm_q=norm_q,
                raw_norm=raw_norm,
            )
            detail = _build_animal_detail(saved_animal)
            cold_resp = LookupResponse(
                result_type=saved_animal.entity_type,  # type: ignore[arg-type]
                query=raw_query,
                detected_lang=ai_res.detected_lang,
                cache_hit=False,
                animal=detail,
            )
            await set_json(redis, cache_key, cold_resp.model_dump(), LOOKUP_CACHE_TTL_SECONDS)
            await set_json(
                redis,
                f"hn:animal:{saved_animal.slug}",
                detail.model_dump(),
                ANIMAL_SLUG_TTL_SECONDS,
            )
            return cold_resp

        final_resp = await run_distributed_singleflight(
            redis=redis,
            lock_key=lock_key,
            cache_check=_check_cache_again,
            producer=_produce_cold_lookup,
            local_flight=_local_singleflight,
        )
        self._schedule_log(
            background_tasks, raw_query, norm_q, final_resp, input_method, start_time
        )
        return final_resp

    async def get_by_slug(
        self,
        db: AsyncSession,
        redis: Redis | None,
        slug: str,
    ) -> AnimalDetailOut:
        cache_key = f"hn:animal:{slug}"
        cached = await get_json(redis, cache_key)
        if isinstance(cached, dict):
            return AnimalDetailOut.model_validate(cached)

        stmt = select(Animal).options(*_animal_load_options()).where(Animal.slug == slug)
        animal = (await db.execute(stmt)).scalar_one_or_none()
        if animal is None:
            raise NotFoundError(f'Không tìm thấy loài vật với mã "{slug}".')

        detail = _build_animal_detail(animal)
        await set_json(redis, cache_key, detail.model_dump(), ANIMAL_SLUG_TTL_SECONDS)
        return detail

    async def get_featured_vietnam(
        self,
        db: AsyncSession,
        redis: Redis | None,
        limit: int = 8,
    ) -> FeaturedAnimalsResponse:
        safe_limit = max(1, min(limit, 12))
        cache_key = f"hn:featured:vn:{safe_limit}"
        cached = await get_json(redis, cache_key)
        if isinstance(cached, dict) and cached.get("items"):
            return FeaturedAnimalsResponse.model_validate(cached)

        stmt = (
            select(Animal)
            .where(
                Animal.entity_type != "generic_group",
                Animal.primary_image_url.is_not(None),
            )
            .order_by(
                Animal.is_vietnam_endemic.desc(),
                Animal.is_curated.desc(),
                Animal.search_count.desc(),
                Animal.canonical_name_vi.asc(),
            )
            .limit(safe_limit)
        )
        animals = (await db.execute(stmt)).scalars().all()
        items = [
            FeaturedAnimalItemOut(
                slug=a.slug,
                canonical_name_vi=a.canonical_name_vi,
                english_name=a.english_name,
                is_vietnam_endemic=a.is_vietnam_endemic,
                thumbnail_url=a.primary_image_url,
            )
            for a in animals
        ]
        response = FeaturedAnimalsResponse(items=items)
        if items:
            await set_json(redis, cache_key, response.model_dump(), FEATURED_TTL_SECONDS)
        return response

    async def get_random_animal(
        self,
        db: AsyncSession,
        vietnam_only: bool = False,
        exclude_slug: str | None = None,
    ) -> LookupResponse:
        stmt = select(Animal).where(
            Animal.entity_type != "generic_group",
            Animal.entity_type != "non_animal",
            Animal.primary_image_url.is_not(None),
        )
        if vietnam_only:
            stmt = stmt.where(Animal.is_vietnam_endemic.is_(True))
        if exclude_slug:
            stmt = stmt.where(Animal.slug != exclude_slug)

        animal = (
            await db.execute(
                stmt.options(*_animal_load_options())
                .order_by(Animal.is_curated.desc(), func.random())
                .limit(1)
            )
        ).scalar_one_or_none()

        # Fallback nếu lọc exclude_slug hoặc vietnam_only không còn ứng viên
        if animal is None:
            fallback_stmt = (
                select(Animal)
                .options(*_animal_load_options())
                .where(
                    Animal.entity_type != "generic_group",
                    Animal.entity_type != "non_animal",
                )
                .order_by(func.random())
                .limit(1)
            )
            animal = (await db.execute(fallback_stmt)).scalar_one_or_none()

        if animal is None:
            raise NotFoundError("Kho dữ liệu hiện chưa có loài vật nào.")

        detail = _build_animal_detail(animal)
        return LookupResponse(
            result_type=animal.entity_type,  # type: ignore[arg-type]
            query=animal.canonical_name_vi,
            detected_lang="vi",
            cache_hit=False,
            animal=detail,
        )
