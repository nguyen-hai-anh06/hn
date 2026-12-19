import logging

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import async_session_factory

router = APIRouter(tags=["health"])
logger = logging.getLogger("hn.health")


@router.get("/health")
async def health_check(request: Request) -> JSONResponse:
    """Kiểm tra trạng thái kết nối PostgreSQL và Redis."""
    settings = get_settings()
    db_status = "down"
    redis_status = "down"

    try:
        async with async_session_factory() as session:
            await session.execute(text("SELECT 1"))
        db_status = "up"
    except Exception as exc:
        logger.warning("Database healthcheck failed: %s", exc)

    redis_client = getattr(request.app.state, "redis", None)
    if redis_client is not None:
        try:
            pong = await redis_client.ping()
            if pong:
                redis_status = "up"
        except Exception as exc:
            logger.warning("Redis healthcheck failed: %s", exc)

    is_healthy = db_status == "up" and redis_status == "up"
    payload = {
        "status": "ok" if is_healthy else "degraded",
        "database": db_status,
        "redis": redis_status,
        "ai_provider": settings.AI_PROVIDER,
        "version": settings.APP_VERSION,
    }
    return JSONResponse(
        status_code=status.HTTP_200_OK if is_healthy else status.HTTP_503_SERVICE_UNAVAILABLE,
        content=payload,
    )
