import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.db.models import User
from app.db.session import get_db


def create_access_token(
    user: User,
    settings: Settings | None = None,
) -> tuple[str, int]:
    """Tạo JWT Bearer token HS256 cho người dùng."""
    cfg = settings or get_settings()
    expire_minutes = max(5, cfg.JWT_EXPIRE_MINUTES)
    now = datetime.now(UTC)
    exp = now + timedelta(minutes=expire_minutes)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, cfg.JWT_SECRET_KEY, algorithm="HS256")
    return token, expire_minutes * 60


def decode_access_token(
    token: str,
    settings: Settings | None = None,
) -> dict[str, Any]:
    """Giải mã và kiểm tra chữ ký/hạn JWT token."""
    cfg = settings or get_settings()
    try:
        payload = jwt.decode(token, cfg.JWT_SECRET_KEY, algorithms=["HS256"])
        if not isinstance(payload, dict) or not payload.get("sub"):
            raise UnauthorizedError("Phiên đăng nhập không hợp lệ.")
        return payload
    except jwt.ExpiredSignatureError as exc:
        raise UnauthorizedError("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.") from exc
    except jwt.InvalidTokenError as exc:
        raise UnauthorizedError("Phiên đăng nhập không hợp lệ.") from exc


def _extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise UnauthorizedError("Header Authorization không đúng định dạng Bearer.")
    return parts[1].strip()


async def _load_user_from_token(db: AsyncSession, token: str, settings: Settings) -> User:
    payload = decode_access_token(token, settings=settings)
    try:
        user_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise UnauthorizedError("Mã định danh người dùng không hợp lệ.") from exc

    stmt = select(User).where(User.id == user_id)
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise UnauthorizedError("Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.")
    return user


async def get_optional_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Trả về User nếu gửi Bearer token hợp lệ, None nếu khách vãng lai."""
    token = _extract_bearer_token(authorization)
    if not token:
        return None
    return await _load_user_from_token(db, token, get_settings())


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Bắt buộc đăng nhập để truy cập các route đồng bộ/cá nhân hóa."""
    token = _extract_bearer_token(authorization)
    if not token:
        raise UnauthorizedError()
    return await _load_user_from_token(db, token, get_settings())


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Bắt buộc quyền Admin cho các route quản trị `/admin`."""
    if current_user.role != "admin":
        raise ForbiddenError()
    return current_user
