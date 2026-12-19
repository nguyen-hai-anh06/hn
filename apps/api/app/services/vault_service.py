from datetime import UTC, datetime

from sqlalchemy import delete, desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.db.models import Animal, User, UserFavorite, UserHistory
from app.schemas.v2 import VaultStateResponse, VaultSyncItemOut, VaultSyncRequest

MAX_HISTORY_ITEMS = 50
MAX_FAVORITE_ITEMS = 200


def _ms_to_dt(ms: int) -> datetime:
    if ms <= 0:
        return datetime.now(UTC)
    return datetime.fromtimestamp(ms / 1000.0, tz=UTC)


def _dt_to_ms(dt: datetime) -> int:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return int(dt.timestamp() * 1000)


def _to_item_out(animal: Animal, ts: datetime) -> VaultSyncItemOut:
    return VaultSyncItemOut(
        slug=animal.slug,
        canonical_name_vi=animal.canonical_name_vi,
        english_name=animal.english_name,
        scientific_name=animal.scientific_name,
        thumbnail_url=animal.primary_image_url,
        entity_type=animal.entity_type,
        saved_at=_dt_to_ms(ts),
    )


async def get_user_vault(db: AsyncSession, user: User) -> VaultStateResponse:
    """Lấy toàn bộ Lịch sử & Yêu thích trên đám mây của người dùng."""
    hist_rows = list(
        (
            await db.execute(
                select(UserHistory)
                .where(UserHistory.user_id == user.id)
                .order_by(desc(UserHistory.viewed_at))
                .limit(MAX_HISTORY_ITEMS)
            )
        )
        .scalars()
        .all()
    )
    fav_rows = list(
        (
            await db.execute(
                select(UserFavorite)
                .where(UserFavorite.user_id == user.id)
                .order_by(desc(UserFavorite.saved_at))
                .limit(MAX_FAVORITE_ITEMS)
            )
        )
        .scalars()
        .all()
    )

    return VaultStateResponse(
        history=[_to_item_out(r.animal, r.viewed_at) for r in hist_rows if r.animal is not None],
        favorites=[_to_item_out(r.animal, r.saved_at) for r in fav_rows if r.animal is not None],
    )


async def sync_vault(
    db: AsyncSession,
    user: User,
    payload: VaultSyncRequest,
) -> VaultStateResponse:
    """Hợp nhất Lịch sử & Yêu thích từ localStorage với PostgreSQL (không mất dữ liệu cũ)."""
    all_slugs = {item.slug for item in [*payload.history, *payload.favorites] if item.slug}
    if all_slugs:
        animals = list(
            (await db.execute(select(Animal).where(Animal.slug.in_(all_slugs)))).scalars().all()
        )
        slug_map = {a.slug: a for a in animals}

        existing_hist = {
            row.animal_id: row
            for row in (
                await db.execute(select(UserHistory).where(UserHistory.user_id == user.id))
            )
            .scalars()
            .all()
        }
        for item in payload.history:
            animal = slug_map.get(item.slug)
            if animal is None:
                continue
            incoming_dt = _ms_to_dt(item.saved_at)
            prev = existing_hist.get(animal.id)
            if prev is None:
                row = UserHistory(user_id=user.id, animal_id=animal.id, viewed_at=incoming_dt)
                db.add(row)
                existing_hist[animal.id] = row
            elif incoming_dt > prev.viewed_at:
                prev.viewed_at = incoming_dt

        existing_fav = {
            row.animal_id: row
            for row in (
                await db.execute(select(UserFavorite).where(UserFavorite.user_id == user.id))
            )
            .scalars()
            .all()
        }
        for item in payload.favorites:
            animal = slug_map.get(item.slug)
            if animal is None:
                continue
            incoming_dt = _ms_to_dt(item.saved_at)
            prev = existing_fav.get(animal.id)
            if prev is None:
                row = UserFavorite(user_id=user.id, animal_id=animal.id, saved_at=incoming_dt)
                db.add(row)
                existing_fav[animal.id] = row
            elif incoming_dt > prev.saved_at:
                prev.saved_at = incoming_dt

        await db.flush()

        # Cắt giữ đúng ngưỡng 50 lịch sử / 200 yêu thích mới nhất
        overflow_hist = list(
            (
                await db.execute(
                    select(UserHistory.animal_id)
                    .where(UserHistory.user_id == user.id)
                    .order_by(desc(UserHistory.viewed_at))
                    .offset(MAX_HISTORY_ITEMS)
                )
            )
            .scalars()
            .all()
        )
        if overflow_hist:
            await db.execute(
                delete(UserHistory).where(
                    UserHistory.user_id == user.id,
                    UserHistory.animal_id.in_(overflow_hist),
                )
            )

        overflow_fav = list(
            (
                await db.execute(
                    select(UserFavorite.animal_id)
                    .where(UserFavorite.user_id == user.id)
                    .order_by(desc(UserFavorite.saved_at))
                    .offset(MAX_FAVORITE_ITEMS)
                )
            )
            .scalars()
            .all()
        )
        if overflow_fav:
            await db.execute(
                delete(UserFavorite).where(
                    UserFavorite.user_id == user.id,
                    UserFavorite.animal_id.in_(overflow_fav),
                )
            )

        await db.commit()

    return await get_user_vault(db, user)


async def _find_animal_by_slug(db: AsyncSession, slug: str) -> Animal:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        raise NotFoundError(f'Không tìm thấy loài vật với mã "{slug}".')
    return animal


async def upsert_favorite(db: AsyncSession, user: User, slug: str) -> VaultSyncItemOut:
    animal = await _find_animal_by_slug(db, slug)
    now = datetime.now(UTC)
    existing = (
        await db.execute(
            select(UserFavorite).where(
                UserFavorite.user_id == user.id, UserFavorite.animal_id == animal.id
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(UserFavorite(user_id=user.id, animal_id=animal.id, saved_at=now))
    else:
        existing.saved_at = now
    await db.commit()
    return _to_item_out(animal, now)


async def remove_favorite(db: AsyncSession, user: User, slug: str) -> None:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        return
    await db.execute(
        delete(UserFavorite).where(
            UserFavorite.user_id == user.id, UserFavorite.animal_id == animal.id
        )
    )
    await db.commit()


async def upsert_history(db: AsyncSession, user: User, slug: str) -> VaultSyncItemOut:
    animal = await _find_animal_by_slug(db, slug)
    now = datetime.now(UTC)
    existing = (
        await db.execute(
            select(UserHistory).where(
                UserHistory.user_id == user.id, UserHistory.animal_id == animal.id
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(UserHistory(user_id=user.id, animal_id=animal.id, viewed_at=now))
    else:
        existing.viewed_at = now
    await db.commit()
    return _to_item_out(animal, now)


async def remove_history_item(db: AsyncSession, user: User, slug: str) -> None:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        return
    await db.execute(
        delete(UserHistory).where(
            UserHistory.user_id == user.id, UserHistory.animal_id == animal.id
        )
    )
    await db.commit()


async def clear_history(db: AsyncSession, user: User) -> None:
    await db.execute(delete(UserHistory).where(UserHistory.user_id == user.id))
    await db.commit()
