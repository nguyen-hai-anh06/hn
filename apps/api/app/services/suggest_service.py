from typing import Any

from redis.asyncio import Redis
from sqlalchemy import case, func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.redis import get_json, set_json
from app.db.models import Animal, AnimalAlias
from app.schemas.animal import SuggestItemOut, SuggestResponse
from app.services.normalizer import normalize_query, normalize_text

SUGGEST_CACHE_TTL_SECONDS = 600  # 10 phút

REGION_LABELS_VI: dict[str, str] = {
    "north": "Bắc",
    "central": "Trung",
    "south": "Nam",
}


def _format_matched_alias(alias: AnimalAlias, animal: Animal) -> str:
    """Định dạng nhãn phụ gợi ý khi khớp theo tên vùng miền hoặc tiếng Anh."""
    region_label = REGION_LABELS_VI.get(alias.region)
    if region_label and alias.alias_text.lower() != animal.canonical_name_vi.lower():
        return f"{alias.alias_text} ({region_label})"
    return alias.alias_text


class SuggestService:
    """Dịch vụ gợi ý autocomplete thuần PostgreSQL + Redis (0 lần gọi LLM)."""

    async def suggest(
        self,
        db: AsyncSession,
        redis: Redis | None,
        query: str,
        limit: int = 8,
    ) -> SuggestResponse:
        norm_q = normalize_text(query)
        if len(norm_q) < 2:
            return SuggestResponse(query=query, items=[])

        safe_limit = max(1, min(limit, 15))
        cache_key = f"hn:suggest:{norm_q}:{safe_limit}"
        cached = await get_json(redis, cache_key)
        if isinstance(cached, dict):
            return SuggestResponse(
                query=query,
                items=[SuggestItemOut.model_validate(item) for item in cached.get("items", [])],
            )

        stripped_q = normalize_query(query)
        prefix_patterns = [f"{norm_q}%"]
        if stripped_q and stripped_q != norm_q and len(stripped_q) >= 2:
            prefix_patterns.append(f"{stripped_q}%")

        prefix_conditions = [AnimalAlias.alias_normalized.like(p) for p in prefix_patterns]
        sim_expr = func.similarity(AnimalAlias.alias_normalized, literal(norm_q))
        match_filter = or_(*prefix_conditions, sim_expr > 0.3)

        is_prefix_expr = case(
            (or_(*prefix_conditions), 0),
            else_=1,
        )

        stmt = (
            select(AnimalAlias, Animal, sim_expr.label("sim"))
            .join(Animal, AnimalAlias.animal_id == Animal.id)
            .where(match_filter, Animal.entity_type != "non_animal")
            .order_by(
                is_prefix_expr.asc(),
                sim_expr.desc(),
                Animal.is_curated.desc(),
                Animal.search_count.desc(),
            )
            .limit(safe_limit * 4)
        )

        rows = (await db.execute(stmt)).all()

        items: list[SuggestItemOut] = []
        seen_animal_ids: set[Any] = set()

        for alias, animal, _sim in rows:
            if animal.id in seen_animal_ids:
                continue
            seen_animal_ids.add(animal.id)

            thumb_url = animal.primary_image_url
            if not thumb_url and animal.media:
                first_img = next((m for m in animal.media if m.media_type == "image"), None)
                if first_img:
                    thumb_url = first_img.thumbnail_url or first_img.url

            items.append(
                SuggestItemOut(
                    slug=animal.slug,
                    canonical_name_vi=animal.canonical_name_vi,
                    matched_alias=_format_matched_alias(alias, animal),
                    english_name=animal.english_name,
                    entity_type=animal.entity_type,  # type: ignore[arg-type]
                    thumbnail_url=thumb_url,
                )
            )
            if len(items) >= safe_limit:
                break

        response = SuggestResponse(query=query, items=items)
        await set_json(
            redis,
            cache_key,
            {"items": [item.model_dump() for item in items]},
            SUGGEST_CACHE_TTL_SECONDS,
        )
        return response
