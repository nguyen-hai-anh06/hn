from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_user
from app.db.models import User
from app.db.session import get_db
from app.schemas.v2 import (
    AdminActionResponse,
    VaultStateResponse,
    VaultSyncItemOut,
    VaultSyncRequest,
)
from app.services.vault_service import (
    clear_history,
    get_user_vault,
    remove_favorite,
    remove_history_item,
    sync_vault,
    upsert_favorite,
    upsert_history,
)

router = APIRouter(prefix="/vault", tags=["vault"])


@router.get("", response_model=VaultStateResponse)
async def read_vault(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VaultStateResponse:
    """Lấy toàn bộ Lịch sử & Yêu thích đã đồng bộ của người dùng."""
    return await get_user_vault(db=db, user=current_user)


@router.post("/sync", response_model=VaultStateResponse)
async def sync_user_vault(
    payload: VaultSyncRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VaultStateResponse:
    """Hợp nhất Lịch sử & Yêu thích từ localStorage lên PostgreSQL."""
    return await sync_vault(db=db, user=current_user, payload=payload)


@router.post("/favorites/{slug}", response_model=VaultSyncItemOut)
async def add_favorite_item(
    slug: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VaultSyncItemOut:
    return await upsert_favorite(db=db, user=current_user, slug=slug)


@router.delete("/favorites/{slug}", response_model=AdminActionResponse)
async def delete_favorite_item(
    slug: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    await remove_favorite(db=db, user=current_user, slug=slug)
    return AdminActionResponse(ok=True, message_vi="Đã xóa khỏi danh sách yêu thích.")


@router.post("/history/{slug}", response_model=VaultSyncItemOut)
async def add_history_item(
    slug: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> VaultSyncItemOut:
    return await upsert_history(db=db, user=current_user, slug=slug)


@router.delete("/history/{slug}", response_model=AdminActionResponse)
async def delete_history_item(
    slug: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    await remove_history_item(db=db, user=current_user, slug=slug)
    return AdminActionResponse(ok=True, message_vi="Đã xóa mục khỏi lịch sử.")


@router.delete("/history", response_model=AdminActionResponse)
async def wipe_history(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    await clear_history(db=db, user=current_user)
    return AdminActionResponse(ok=True, message_vi="Đã xóa toàn bộ lịch sử.")
