"""Script nạp bộ dữ liệu tuyển chọn (idempotent) vào PostgreSQL."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Animal, AnimalAlias, AnimalMedia, AnimalRelation
from app.db.session import async_session_factory, engine
from app.services.normalizer import normalize_query, normalize_text

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger("hn.seed")

DATA_PATH = Path(__file__).resolve().parent.parent / "app" / "data" / "curated_animals.json"


def _build_desired_aliases(entry: dict[str, Any]) -> list[dict[str, Any]]:
    """Tạo danh sách alias chuẩn hóa và khử trùng theo (alias_normalized, region)."""
    raw_aliases: list[dict[str, Any]] = list(entry.get("aliases") or [])

    if entry.get("canonical_name_vi"):
        raw_aliases.insert(
            0,
            {
                "text": entry["canonical_name_vi"],
                "lang": "vi",
                "region": "standard",
                "is_primary": True,
            },
        )
    if entry.get("english_name"):
        raw_aliases.append(
            {
                "text": entry["english_name"],
                "lang": "en",
                "region": "standard",
                "is_primary": False,
            }
        )
    if entry.get("scientific_name"):
        raw_aliases.append(
            {
                "text": entry["scientific_name"],
                "lang": "scientific",
                "region": "standard",
                "is_primary": False,
            }
        )

    deduped: dict[tuple[str, str], dict[str, Any]] = {}
    for item in raw_aliases:
        alias_text = str(item["text"]).strip()
        if not alias_text:
            continue
        lang = str(item.get("lang") or "vi")
        region = str(item.get("region") or "standard")
        is_primary = bool(item.get("is_primary", False))

        norm_full = normalize_text(alias_text)
        if not norm_full:
            continue

        key_full = (norm_full, region)
        if key_full not in deduped:
            deduped[key_full] = {
                "alias_text": alias_text,
                "alias_normalized": norm_full,
                "lang": lang,
                "region": region,
                "is_primary": is_primary,
            }
        elif is_primary:
            deduped[key_full]["is_primary"] = True

        # Nếu là tiếng Việt có tiền tố phân loại (VD: "Con dông"), bổ sung dạng lược tiền tố
        if lang == "vi":
            norm_stripped = normalize_query(alias_text)
            if norm_stripped and norm_stripped != norm_full:
                key_stripped = (norm_stripped, "standard")
                if key_stripped not in deduped:
                    deduped[key_stripped] = {
                        "alias_text": alias_text,
                        "alias_normalized": norm_stripped,
                        "lang": lang,
                        "region": "standard",
                        "is_primary": False,
                    }

    return list(deduped.values())


async def _upsert_animal(session: AsyncSession, entry: dict[str, Any]) -> tuple[Animal, int, int]:
    """Tạo mới hoặc cập nhật idempotent một thực thể loài vật kèm alias và media."""
    slug: str = entry["slug"]
    media_entries: list[dict[str, Any]] = entry.get("media") or []
    primary_image_url = next(
        (m["url"] for m in media_entries if m.get("media_type", "image") == "image"),
        None,
    )

    result = await session.execute(select(Animal).where(Animal.slug == slug))
    animal = result.scalar_one_or_none()

    if animal is None:
        animal = Animal(
            slug=slug,
            canonical_name_vi=entry["canonical_name_vi"],
            english_name=entry.get("english_name"),
            scientific_name=entry.get("scientific_name"),
            entity_type=entry["entity_type"],
            taxonomy_class_vi=entry.get("taxonomy_class_vi"),
            habitat_vi=entry.get("habitat_vi"),
            diet_vi=entry.get("diet_vi"),
            conservation_status=entry.get("conservation_status", "UNKNOWN"),
            is_vietnam_endemic=bool(entry.get("is_vietnam_endemic", False)),
            short_description_vi=entry.get("short_description_vi"),
            fun_fact_vi=entry.get("fun_fact_vi"),
            primary_image_url=primary_image_url,
            is_curated=True,
            source_provider=entry.get("source_provider", "curated"),
        )
        session.add(animal)
        await session.flush()
    else:
        animal.canonical_name_vi = entry["canonical_name_vi"]
        animal.english_name = entry.get("english_name")
        animal.scientific_name = entry.get("scientific_name")
        animal.entity_type = entry["entity_type"]
        animal.taxonomy_class_vi = entry.get("taxonomy_class_vi")
        animal.habitat_vi = entry.get("habitat_vi")
        animal.diet_vi = entry.get("diet_vi")
        animal.conservation_status = entry.get("conservation_status", "UNKNOWN")
        animal.is_vietnam_endemic = bool(entry.get("is_vietnam_endemic", False))
        animal.short_description_vi = entry.get("short_description_vi")
        animal.fun_fact_vi = entry.get("fun_fact_vi")
        animal.primary_image_url = primary_image_url
        animal.is_curated = True
        animal.source_provider = entry.get("source_provider", "curated")
        await session.flush()

    # Sync aliases idempotently
    desired_aliases = _build_desired_aliases(entry)
    desired_alias_map = {
        (a["alias_normalized"], a["region"]): a for a in desired_aliases
    }
    existing_aliases_res = await session.execute(
        select(AnimalAlias).where(AnimalAlias.animal_id == animal.id)
    )
    existing_aliases = existing_aliases_res.scalars().all()
    existing_alias_map = {
        (a.alias_normalized, a.region): a for a in existing_aliases
    }

    for key, existing_alias in existing_alias_map.items():
        if key not in desired_alias_map:
            await session.delete(existing_alias)

    for key, desired in desired_alias_map.items():
        existing_alias = existing_alias_map.get(key)
        if existing_alias is None:
            session.add(AnimalAlias(animal_id=animal.id, **desired))
        else:
            existing_alias.alias_text = desired["alias_text"]
            existing_alias.lang = desired["lang"]
            existing_alias.is_primary = desired["is_primary"]

    # Sync media idempotently
    now = datetime.now(UTC)
    desired_media_map: dict[tuple[str, str], dict[str, Any]] = {}
    for idx, m in enumerate(media_entries):
        media_type = m.get("media_type", "image")
        url = m["url"]
        desired_media_map[(media_type, url)] = {
            "media_type": media_type,
            "url": url,
            "thumbnail_url": m.get("thumbnail_url") or url,
            "caption_vi": m.get("caption_vi") or entry["canonical_name_vi"],
            "author": m.get("author"),
            "license": m.get("license"),
            "source_name": m.get("source_name", "wikimedia"),
            "source_page_url": m.get("source_page_url"),
            "width": m.get("width"),
            "height": m.get("height"),
            "sort_order": int(m.get("sort_order", idx)),
            "is_verified": bool(m.get("is_verified", True)),
            "last_checked_at": now,
        }

    existing_media_res = await session.execute(
        select(AnimalMedia).where(AnimalMedia.animal_id == animal.id)
    )
    existing_media_list = existing_media_res.scalars().all()
    existing_media_map = {(m.media_type, m.url): m for m in existing_media_list}

    for key, existing_media in existing_media_map.items():
        if key not in desired_media_map:
            await session.delete(existing_media)

    for key, desired in desired_media_map.items():
        existing_media = existing_media_map.get(key)
        if existing_media is None:
            session.add(AnimalMedia(animal_id=animal.id, **desired))
        else:
            for field, val in desired.items():
                setattr(existing_media, field, val)

    return animal, len(desired_alias_map), len(desired_media_map)


async def _sync_relations(
    session: AsyncSession,
    entries: list[dict[str, Any]],
    slug_to_id: dict[str, Any],
) -> int:
    """Đồng bộ bảng animal_relations cho các nhóm loài chung hoặc loài liên quan."""
    relation_count = 0
    for entry in entries:
        parent_id = slug_to_id.get(entry["slug"])
        if parent_id is None:
            continue

        desired_related_ids = [
            slug_to_id[rel_slug]
            for rel_slug in (entry.get("related_slugs") or [])
            if rel_slug in slug_to_id and slug_to_id[rel_slug] != parent_id
        ]
        desired_set = set(desired_related_ids)

        existing_res = await session.execute(
            select(AnimalRelation).where(AnimalRelation.animal_id == parent_id)
        )
        existing_rels = existing_res.scalars().all()
        existing_set = {r.related_animal_id for r in existing_rels}

        for rel in existing_rels:
            if rel.related_animal_id not in desired_set:
                await session.delete(rel)

        for rel_id in desired_set:
            if rel_id not in existing_set:
                session.add(
                    AnimalRelation(
                        animal_id=parent_id,
                        related_animal_id=rel_id,
                        relation_type="example_species",
                    )
                )
        relation_count += len(desired_set)

    return relation_count


async def seed_database(data_path: Path = DATA_PATH) -> None:
    """Nạp toàn bộ dữ liệu từ curated_animals.json vào PostgreSQL một cách idempotent."""
    raw_text = await asyncio.to_thread(data_path.read_text, encoding="utf-8")
    entries: list[dict[str, Any]] = json.loads(raw_text)

    slug_to_id: dict[str, Any] = {}
    total_aliases = 0
    total_media = 0

    async with async_session_factory() as session:
        async with session.begin():
            for entry in entries:
                animal, alias_cnt, media_cnt = await _upsert_animal(session, entry)
                slug_to_id[animal.slug] = animal.id
                total_aliases += alias_cnt
                total_media += media_cnt

            total_relations = await _sync_relations(session, entries, slug_to_id)

    logger.info(
        "Seed hoàn tất: %d loài vật, %d tên gọi (aliases), %d media, %d liên kết.",
        len(entries),
        total_aliases,
        total_media,
        total_relations,
    )


async def main() -> None:
    try:
        await seed_database()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
