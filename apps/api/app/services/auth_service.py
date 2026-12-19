import asyncio
import hashlib
import logging
import secrets
import smtplib
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage

from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import create_access_token
from app.core.config import Settings, get_settings
from app.core.exceptions import BadRequestError, UnauthorizedError
from app.db.models import MagicLinkToken, User
from app.schemas.v2 import AuthTokenResponse, MagicLinkResponse, UserOut

logger = logging.getLogger("hn.auth")

MAGIC_LINK_TTL_MINUTES = 15


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _user_to_out(user: User) -> UserOut:
    role = "admin" if user.role == "admin" else "user"
    return UserOut(
        id=str(user.id),
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        role=role,
        auth_provider=user.auth_provider,
    )


def _send_smtp_magic_link(settings: Settings, to_email: str, login_url: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = "Liên kết đăng nhập hn — Gọi tên, thấy muôn loài"
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(
        "Xin chào,\n\n"
        "Bấm vào đường dẫn sau để đăng nhập ứng dụng hn (hiệu lực trong 15 phút):\n"
        f"{login_url}\n\n"
        "Nếu bạn không yêu cầu đăng nhập, vui lòng bỏ qua email này."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        smtp.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(msg)


async def _upsert_user(
    db: AsyncSession,
    *,
    email: str,
    auth_provider: str,
    display_name: str | None = None,
    avatar_url: str | None = None,
    google_sub: str | None = None,
    settings: Settings | None = None,
) -> User:
    cfg = settings or get_settings()
    clean_email = email.strip().lower()
    should_be_admin = clean_email in set(cfg.ADMIN_EMAILS)

    filters = [User.email == clean_email]
    if google_sub:
        filters.append(User.google_sub == google_sub)

    user = (await db.execute(select(User).where(or_(*filters)))).scalar_one_or_none()
    now = datetime.now(UTC)

    if user is None:
        fallback_name = display_name or clean_email.split("@")[0][:120]
        user = User(
            email=clean_email,
            display_name=fallback_name,
            avatar_url=avatar_url,
            role="admin" if should_be_admin else "user",
            auth_provider=auth_provider,
            google_sub=google_sub,
            last_login_at=now,
        )
        db.add(user)
    else:
        if display_name and not user.display_name:
            user.display_name = display_name[:120]
        if avatar_url:
            user.avatar_url = avatar_url
        if google_sub and not user.google_sub:
            user.google_sub = google_sub
        if should_be_admin and user.role != "admin":
            user.role = "admin"
        user.last_login_at = now

    await db.commit()
    await db.refresh(user)
    return user


async def request_magic_link(
    db: AsyncSession,
    email: str,
    next_path: str = "/",
    settings: Settings | None = None,
) -> MagicLinkResponse:
    """Tạo token Magic Link 1 lần và gửi email (hoặc trả dev link khi chưa cấu hình SMTP)."""
    cfg = settings or get_settings()
    clean_email = email.strip().lower()
    raw_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(minutes=MAGIC_LINK_TTL_MINUTES)

    db.add(
        MagicLinkToken(
            email=clean_email,
            token_hash=_hash_token(raw_token),
            expires_at=expires_at,
        )
    )
    await db.commit()

    safe_next = next_path if next_path.startswith("/") else "/"
    frontend_base = cfg.FRONTEND_BASE_URL.rstrip("/")
    login_url = f"{frontend_base}/auth/verify?token={raw_token}&next={safe_next}"

    if cfg.SMTP_HOST.strip():
        try:
            await asyncio.to_thread(_send_smtp_magic_link, cfg, clean_email, login_url)
        except Exception as exc:
            logger.warning("SMTP send failed for %s: %s", clean_email, exc)
            raise BadRequestError(
                "Không gửi được email đăng nhập lúc này, vui lòng thử lại sau."
            ) from exc

    expose_dev = cfg.should_expose_dev_magic_link and not cfg.SMTP_HOST.strip()
    return MagicLinkResponse(
        sent=True,
        message_vi=(
            "Đã tạo liên kết đăng nhập. Bấm liên kết bên dưới để đăng nhập ngay!"
            if expose_dev
            else f"Đã gửi liên kết đăng nhập tới {clean_email}. Vui lòng kiểm tra hộp thư nhé!"
        ),
        expires_in_seconds=MAGIC_LINK_TTL_MINUTES * 60,
        dev_magic_token=raw_token if expose_dev else None,
        dev_login_url=login_url if expose_dev else None,
    )


async def verify_magic_link(
    db: AsyncSession,
    raw_token: str,
    settings: Settings | None = None,
) -> AuthTokenResponse:
    """Xác thực Magic Link 1 lần và cấp JWT access token."""
    cfg = settings or get_settings()
    token_hash = _hash_token(raw_token.strip())
    record = (
        await db.execute(select(MagicLinkToken).where(MagicLinkToken.token_hash == token_hash))
    ).scalar_one_or_none()

    now = datetime.now(UTC)
    if record is None or record.used_at is not None or record.expires_at < now:
        raise UnauthorizedError("Liên kết đăng nhập không hợp lệ hoặc đã hết hạn.")

    record.used_at = now
    user = await _upsert_user(
        db,
        email=record.email,
        auth_provider="magic_link",
        settings=cfg,
    )
    access_token, expires_in = create_access_token(user, settings=cfg)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in_seconds=expires_in,
        user=_user_to_out(user),
    )


async def authenticate_with_google(
    db: AsyncSession,
    raw_id_token: str,
    settings: Settings | None = None,
) -> AuthTokenResponse:
    """Xác thực Google OAuth ID Token và cấp JWT cho người dùng."""
    cfg = settings or get_settings()
    if not cfg.GOOGLE_OAUTH_CLIENT_ID.strip():
        raise BadRequestError(
            "Chưa cấu hình GOOGLE_OAUTH_CLIENT_ID trên máy chủ.",
            code="GOOGLE_OAUTH_NOT_CONFIGURED",
        )

    try:
        id_info = await asyncio.to_thread(
            google_id_token.verify_oauth2_token,
            raw_id_token,
            google_requests.Request(),
            cfg.GOOGLE_OAUTH_CLIENT_ID.strip(),
        )
    except Exception as exc:
        raise UnauthorizedError("Xác thực Google thất bại hoặc token đã hết hạn.") from exc

    email = str(id_info.get("email") or "").strip().lower()
    sub = str(id_info.get("sub") or "").strip()
    if not email or not sub or not id_info.get("email_verified", False):
        raise UnauthorizedError("Tài khoản Google chưa xác minh email.")

    user = await _upsert_user(
        db,
        email=email,
        display_name=id_info.get("name"),
        avatar_url=id_info.get("picture"),
        google_sub=sub,
        auth_provider="google",
        settings=cfg,
    )
    access_token, expires_in = create_access_token(user, settings=cfg)
    return AuthTokenResponse(
        access_token=access_token,
        expires_in_seconds=expires_in,
        user=_user_to_out(user),
    )
