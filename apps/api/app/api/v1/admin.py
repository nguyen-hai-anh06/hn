from fastapi import APIRouter, Depends, Query, Request
from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import require_admin
from app.core.exceptions import NotFoundError
from app.db.models import Animal, User
from app.db.session import get_db
from app.schemas.v2 import (
    AdminActionResponse,
    AdminAnimalCreateRequest,
    AdminAnimalDetailResponse,
    AdminAnimalListResponse,
    AdminAnimalUpdateRequest,
    AdminReportListResponse,
    AdminReportUpdateRequest,
)
from app.services.admin_service import (
    create_animal_admin,
    get_animal_admin,
    invalidate_animal_cache,
    list_animals_admin,
    list_reports,
    update_animal_admin,
    update_report_status,
)

router = APIRouter(prefix="/admin", tags=["admin"])


def _get_redis(request: Request) -> Redis | None:
    return getattr(request.app.state, "redis", None)


@router.get("/reports", response_model=AdminReportListResponse)
async def admin_list_reports(
    status: str | None = Query(default=None, pattern="^(open|resolved|dismissed)$"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminReportListResponse:
    return await list_reports(db=db, status_filter=status, limit=limit, offset=offset)


@router.patch("/reports/{report_id}", response_model=AdminActionResponse)
async def admin_update_report(
    report_id: str,
    payload: AdminReportUpdateRequest,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    return await update_report_status(
        db=db,
        report_id=report_id,
        new_status=payload.status,
        admin_user=admin,
    )


@router.get("/animals", response_model=AdminAnimalListResponse)
async def admin_list_animals(
    q: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminAnimalListResponse:
    return await list_animals_admin(db=db, q=q, limit=limit, offset=offset)


@router.post("/animals", response_model=AdminAnimalDetailResponse)
async def admin_create_animal(
    payload: AdminAnimalCreateRequest,
    request: Request,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminAnimalDetailResponse:
    return await create_animal_admin(db=db, payload=payload, redis=_get_redis(request))


@router.get("/animals/{slug}", response_model=AdminAnimalDetailResponse)
async def admin_get_animal(
    slug: str,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminAnimalDetailResponse:
    return await get_animal_admin(db=db, slug=slug)


@router.patch("/animals/{slug}", response_model=AdminAnimalDetailResponse)
async def admin_update_animal(
    slug: str,
    payload: AdminAnimalUpdateRequest,
    request: Request,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminAnimalDetailResponse:
    updated, _invalidated = await update_animal_admin(
        db=db,
        slug=slug,
        payload=payload,
        redis=_get_redis(request),
    )
    return updated


@router.post("/cache/invalidate/{slug}", response_model=AdminActionResponse)
async def admin_invalidate_cache(
    slug: str,
    request: Request,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> AdminActionResponse:
    animal = (await db.execute(select(Animal).where(Animal.slug == slug))).scalar_one_or_none()
    if animal is None:
        raise NotFoundError(f'Không tìm thấy loài vật "{slug}".')
    count = await invalidate_animal_cache(_get_redis(request), animal)
    return AdminActionResponse(
        ok=True,
        message_vi=f"Đã xóa {count} khóa cache Redis cho {animal.canonical_name_vi}.",
        invalidated_keys=count,
    )
