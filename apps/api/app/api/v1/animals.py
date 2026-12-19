from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_optional_current_user
from app.core.rate_limit import rate_limit_lookup, rate_limit_report, rate_limit_suggest
from app.db.models import User
from app.db.session import get_db
from app.providers.ai.base import AIProvider
from app.providers.ai.factory import get_ai_provider
from app.schemas.animal import (
    AnimalDetailOut,
    FeaturedAnimalsResponse,
    LookupRequest,
    LookupResponse,
    SuggestResponse,
)
from app.schemas.v2 import AnimalReportCreateRequest, AnimalReportCreateResponse
from app.services.admin_service import create_animal_report
from app.services.lookup_service import AnimalLookupService
from app.services.media_service import MediaService
from app.services.suggest_service import SuggestService

router = APIRouter(prefix="/animals", tags=["animals"])


def get_redis_from_request(request: Request) -> Redis | None:
    return getattr(request.app.state, "redis", None)


def get_lookup_service(
    ai_provider: AIProvider = Depends(get_ai_provider),
) -> AnimalLookupService:
    return AnimalLookupService(ai_provider=ai_provider, media_service=MediaService())


def get_suggest_service() -> SuggestService:
    return SuggestService()


@router.post(
    "/lookup",
    response_model=LookupResponse,
    dependencies=[Depends(rate_limit_lookup)],
)
async def lookup_animal(
    payload: LookupRequest,
    request: Request,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    service: AnimalLookupService = Depends(get_lookup_service),
) -> LookupResponse:
    """Tra cứu loài vật từ văn bản hoặc kết quả giọng nói (Redis -> Postgres -> Gemini + Media)."""
    redis = get_redis_from_request(request)
    return await service.lookup(
        db=db,
        redis=redis,
        query=payload.query,
        source_lang=payload.source_lang,
        input_method=payload.input_method,
        background_tasks=background_tasks,
    )


@router.get(
    "/suggest",
    response_model=SuggestResponse,
    dependencies=[Depends(rate_limit_suggest)],
)
async def suggest_animals(
    request: Request,
    q: str = Query(..., min_length=1, max_length=100, description="Chuỗi người dùng đang gõ"),
    limit: int = Query(default=8, ge=1, le=15),
    db: AsyncSession = Depends(get_db),
    service: SuggestService = Depends(get_suggest_service),
) -> SuggestResponse:
    """Gợi ý autocomplete siêu nhanh từ PostgreSQL (không gọi LLM)."""
    redis = get_redis_from_request(request)
    return await service.suggest(db=db, redis=redis, query=q, limit=limit)


@router.get("/featured", response_model=FeaturedAnimalsResponse)
async def get_featured_animals(
    request: Request,
    limit: int = Query(default=8, ge=1, le=12),
    db: AsyncSession = Depends(get_db),
    service: AnimalLookupService = Depends(get_lookup_service),
) -> FeaturedAnimalsResponse:
    """Lấy danh sách các loài vật Việt Nam nổi bật cho thanh gợi ý trang chủ."""
    redis = get_redis_from_request(request)
    return await service.get_featured_vietnam(db=db, redis=redis, limit=limit)


@router.get("/random", response_model=LookupResponse)
async def get_random_animal(
    vietnam_only: bool = Query(default=False),
    exclude_slug: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    service: AnimalLookupService = Depends(get_lookup_service),
) -> LookupResponse:
    """Trả ngẫu nhiên một loài vật hợp lệ phục vụ tính năng Khám phá."""
    return await service.get_random_animal(
        db=db, vietnam_only=vietnam_only, exclude_slug=exclude_slug
    )


@router.get("/{slug}", response_model=AnimalDetailOut)
async def get_animal_by_slug(
    slug: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    service: AnimalLookupService = Depends(get_lookup_service),
) -> AnimalDetailOut:
    """Lấy hồ sơ chi tiết của một loài vật theo slug (cho trang chia sẻ /animal/[slug])."""
    redis = get_redis_from_request(request)
    return await service.get_by_slug(db=db, redis=redis, slug=slug)


@router.post(
    "/{slug}/report",
    response_model=AnimalReportCreateResponse,
    dependencies=[Depends(rate_limit_report)],
)
async def report_animal_issue(
    slug: str,
    payload: AnimalReportCreateRequest,
    db: AsyncSession = Depends(get_db),
    reporter: User | None = Depends(get_optional_current_user),
) -> AnimalReportCreateResponse:
    """Gửi báo lỗi ảnh hỏng hoặc sai thông tin loài vật tới Admin CMS."""
    return await create_animal_report(db=db, slug=slug, payload=payload, reporter=reporter)
