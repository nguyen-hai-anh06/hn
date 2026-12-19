"""Script kiểm tra định kỳ URL ảnh/audio trong DB và tự tìm nguồn thay thế nếu hỏng."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from typing import Any

import httpx
from redis.asyncio import Redis
from sqlalchemy import asc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.redis import delete_key
from app.db.models import Animal, AnimalMedia
from app.db.session import async_session_factory, engine
from app.services.media_service import MediaService

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger("hn.verify_media")

PROBE_HEADERS = {
    "User-Agent": "hn-animal-encyclopedia/2.0 (https://github.com/nguyen-hai-anh06/hn)"
}


@dataclass(slots=True)
class VerifyReport:
    """Tổng kết kết quả kiểm tra đường dẫn media."""

    checked: int = 0
    healthy: int = 0
    broken: int = 0
    animals_refreshed: int = 0
    new_media_added: int = 0


def _is_valid_content_type(content_type: str | None, media_type: str) -> bool:
    if not content_type:
        return True
    lower = content_type.split(";")[0].strip().lower()
    if lower in {"application/octet-stream", "binary/octet-stream"}:
        return True
    if media_type == "image":
        return lower.startswith("image/")
    if media_type == "audio":
        return lower.startswith("audio/") or lower in {"application/ogg", "video/ogg"}
    return True


async def probe_media_url(
    client: httpx.AsyncClient,
    url: str,
    media_type: str = "image",
) -> bool:
    """Gửi HEAD (fallback Range GET nếu server chặn HEAD) để kiểm tra URL còn sống."""
    if not url.startswith("https://") and not url.startswith("http://"):
        return False

    try:
        resp = await client.head(url, headers=PROBE_HEADERS, follow_redirects=True)
        if resp.status_code in {403, 405}:
            resp = await client.get(
                url,
                headers={**PROBE_HEADERS, "Range": "bytes=0-0"},
                follow_redirects=True,
            )
        if resp.status_code >= 400:
            return False
        return _is_valid_content_type(resp.headers.get("content-type"), media_type)
    except Exception:
        return False


async def _invalidate_animal_redis(redis: Redis | None, slug: str) -> None:
    if redis is None:
        return
    await delete_key(redis, f"hn:animal:{slug}")
    for limit in (6, 8, 10, 12):
        await delete_key(redis, f"hn:featured:vn:{limit}")


async def verify_and_repair_media(
    db: AsyncSession,
    http_client: httpx.AsyncClient,
    media_service: MediaService | None = None,
    redis: Redis | None = None,
    *,
    limit: int = 200,
    animal_slug: str | None = None,
    dry_run: bool = False,
    concurrency: int = 8,
) -> VerifyReport:
    """Kiểm tra AnimalMedia đang verified, đánh dấu link hỏng và tự tìm ảnh thay thế."""
    report = VerifyReport()
    stmt = (
        select(AnimalMedia)
        .join(Animal, Animal.id == AnimalMedia.animal_id)
        .where(AnimalMedia.is_verified.is_(True))
        .order_by(asc(AnimalMedia.last_checked_at), asc(AnimalMedia.sort_order))
        .limit(max(1, limit))
    )
    if animal_slug:
        stmt = stmt.where(Animal.slug == animal_slug)

    rows = list((await db.execute(stmt)).scalars().all())
    if not rows:
        return report

    semaphore = asyncio.Semaphore(max(1, concurrency))

    async def _check_one(media: AnimalMedia) -> tuple[AnimalMedia, bool]:
        async with semaphore:
            ok = await probe_media_url(http_client, media.url, media.media_type)
            return media, ok

    results = await asyncio.gather(*[_check_one(row) for row in rows])
    now = datetime.now(UTC)
    affected_animal_ids: set[Any] = set()

    for media, ok in results:
        report.checked += 1
        if ok:
            report.healthy += 1
        else:
            report.broken += 1
            affected_animal_ids.add(media.animal_id)
        if not dry_run:
            media.last_checked_at = now
            if not ok:
                media.is_verified = False

    if dry_run:
        return report

    await db.flush()

    if affected_animal_ids:
        svc = media_service or MediaService()
        animals_stmt = select(Animal).where(Animal.id.in_(affected_animal_ids))
        animals = list((await db.execute(animals_stmt)).scalars().all())

        for animal in animals:
            remaining_stmt = (
                select(AnimalMedia)
                .where(
                    AnimalMedia.animal_id == animal.id,
                    AnimalMedia.media_type == "image",
                    AnimalMedia.is_verified.is_(True),
                )
                .order_by(asc(AnimalMedia.sort_order))
            )
            remaining_images = list((await db.execute(remaining_stmt)).scalars().all())

            # Nếu mất ảnh chính hoặc còn quá ít ảnh xác minh -> tự thu thập bổ sung
            primary_broken = not remaining_images or (
                animal.primary_image_url is not None
                and all(img.url != animal.primary_image_url for img in remaining_images)
            )
            if primary_broken:
                existing_urls_stmt = select(AnimalMedia.url).where(
                    AnimalMedia.animal_id == animal.id
                )
                existing_urls = set((await db.execute(existing_urls_stmt)).scalars().all())
                collected = await svc.collect_for_animal(
                    slug=animal.slug,
                    canonical_name_vi=animal.canonical_name_vi,
                    english_name=animal.english_name,
                    scientific_name=animal.scientific_name,
                    include_audio=False,
                    client=http_client,
                )
                added = 0
                for idx, item in enumerate(collected.images):
                    if item.url in existing_urls:
                        continue
                    existing_urls.add(item.url)
                    db.add(
                        AnimalMedia(
                            animal_id=animal.id,
                            media_type="image",
                            url=item.url,
                            thumbnail_url=item.thumbnail_url,
                            caption_vi=item.caption_vi,
                            author=item.author,
                            license=item.license,
                            source_name=item.source_name,
                            source_page_url=item.source_page_url,
                            width=item.width,
                            height=item.height,
                            sort_order=len(remaining_images) + idx,
                            is_verified=True,
                            last_checked_at=now,
                        )
                    )
                    added += 1

                await db.flush()
                refreshed_stmt = (
                    select(AnimalMedia)
                    .where(
                        AnimalMedia.animal_id == animal.id,
                        AnimalMedia.media_type == "image",
                        AnimalMedia.is_verified.is_(True),
                    )
                    .order_by(asc(AnimalMedia.sort_order))
                )
                refreshed = list((await db.execute(refreshed_stmt)).scalars().all())
                animal.primary_image_url = refreshed[0].url if refreshed else None
                report.new_media_added += added
                report.animals_refreshed += 1
                await _invalidate_animal_redis(redis, animal.slug)

    await db.commit()
    return report


async def main_async(limit: int, animal_slug: str | None, dry_run: bool) -> VerifyReport:
    settings = get_settings()
    redis_client: Redis | None = None
    try:
        redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
    except Exception:
        redis_client = None

    try:
        async with (
            httpx.AsyncClient(timeout=5.0) as http_client,
            async_session_factory() as db,
        ):
            return await verify_and_repair_media(
                db=db,
                http_client=http_client,
                redis=redis_client,
                limit=limit,
                animal_slug=animal_slug,
                dry_run=dry_run,
            )
    finally:
        if redis_client is not None:
            await redis_client.aclose()
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Kiểm tra và sửa link ảnh/audio hỏng cho hn.")
    parser.add_argument("--limit", type=int, default=200, help="Số bản ghi tối đa mỗi lượt")
    parser.add_argument("--animal-slug", type=str, default=None, help="Chỉ kiểm tra 1 loài")
    parser.add_argument("--dry-run", action="store_true", help="Chỉ kiểm tra, không ghi DB")
    args = parser.parse_args()

    result = asyncio.run(main_async(args.limit, args.animal_slug, args.dry_run))
    logger.info("Kết quả kiểm tra media: %s", json.dumps(asdict(result), ensure_ascii=False))


if __name__ == "__main__":
    main()
