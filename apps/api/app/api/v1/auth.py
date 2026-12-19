from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_user
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_auth
from app.db.models import User
from app.db.session import get_db
from app.schemas.v2 import (
    AuthTokenResponse,
    GoogleAuthRequest,
    MagicLinkRequest,
    MagicLinkResponse,
    MagicLinkVerifyRequest,
    UserOut,
)
from app.services.auth_service import (
    _user_to_out,
    authenticate_with_google,
    request_magic_link,
    verify_magic_link,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/magic-link",
    response_model=MagicLinkResponse,
    dependencies=[Depends(rate_limit_auth)],
)
async def send_magic_link(
    payload: MagicLinkRequest,
    db: AsyncSession = Depends(get_db),
) -> MagicLinkResponse:
    """Gửi liên kết đăng nhập một lần qua email (hoặc trả dev link ở môi trường dev)."""
    return await request_magic_link(
        db=db,
        email=payload.email,
        next_path=payload.next_path,
        settings=get_settings(),
    )


@router.post(
    "/verify",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit_auth)],
)
async def verify_magic_link_token(
    payload: MagicLinkVerifyRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Xác thực Magic Link token và trả về JWT Bearer token."""
    return await verify_magic_link(
        db=db,
        raw_token=payload.token,
        settings=get_settings(),
    )


@router.post(
    "/google",
    response_model=AuthTokenResponse,
    dependencies=[Depends(rate_limit_auth)],
)
async def login_with_google(
    payload: GoogleAuthRequest,
    db: AsyncSession = Depends(get_db),
) -> AuthTokenResponse:
    """Đăng nhập tùy chọn bằng Google OAuth ID Token."""
    return await authenticate_with_google(
        db=db,
        raw_id_token=payload.id_token,
        settings=get_settings(),
    )


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Lấy thông tin tài khoản đang đăng nhập."""
    return _user_to_out(current_user)
