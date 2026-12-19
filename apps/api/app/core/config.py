import json
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def _parse_str_list(value: str | list[str], default: list[str] | None = None) -> list[str]:
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    raw = str(value).strip()
    if not raw:
        return list(default or [])
    if raw.startswith("["):
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(item).strip() for item in parsed if str(item).strip()]
    return [item.strip() for item in raw.split(",") if item.strip()]


class Settings(BaseSettings):
    """Cấu hình ứng dụng Backend đọc từ biến môi trường."""

    model_config = SettingsConfigDict(
        env_file=("../../.env", ".env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    APP_NAME: str = "hn API"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: Literal["development", "staging", "production"] = "development"

    DATABASE_URL: str = "postgresql+asyncpg://hn:hn_dev_password@localhost:5432/hn_db"
    REDIS_URL: str = "redis://localhost:6379/0"

    AI_PROVIDER: str = "gemini"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"
    UNSPLASH_ACCESS_KEY: str = ""

    # Phase 6 (v2.0): Multi-Provider AI Fallback & Circuit Breaker
    AI_FALLBACK_PROVIDERS: Annotated[list[str], NoDecode] = ["groq", "openai"]
    AI_CIRCUIT_BREAKER_THRESHOLD: int = 2
    AI_CIRCUIT_BREAKER_COOLDOWN_SECONDS: int = 60
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_STT_MODEL: str = "gpt-4o-mini-transcribe"
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    GROQ_STT_MODEL: str = "whisper-large-v3"
    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1"

    # Phase 6 (v2.0): Cloudflare R2 / S3 Image Mirroring
    R2_ENABLED: bool = False
    R2_ACCOUNT_ID: str = ""
    R2_ENDPOINT_URL: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = "hn-media"
    R2_PUBLIC_BASE_URL: str = ""

    # Phase 6 (v2.0): Auth, Vault Sync & Admin CMS
    JWT_SECRET_KEY: str = "hn-dev-insecure-jwt-secret-change-in-production-32b"
    JWT_EXPIRE_MINUTES: int = 10080
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    ADMIN_EMAILS: Annotated[list[str], NoDecode] = []
    AUTH_DEV_EXPOSE_MAGIC_LINK: bool | None = None
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@hn.app"
    FRONTEND_BASE_URL: str = "http://localhost:3000"

    ALLOWED_ORIGINS: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    RATE_LIMIT_ENABLED: bool = True
    LOG_LEVEL: str = "INFO"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        raw = str(value).strip()
        if raw.startswith("postgres://"):
            raw = f"postgresql+asyncpg://{raw[len('postgres://') :]}"
        elif raw.startswith("postgresql://") and not raw.startswith("postgresql+"):
            raw = f"postgresql+asyncpg://{raw[len('postgresql://') :]}"
        if "sslmode=" in raw and raw.startswith("postgresql+asyncpg://"):
            raw = raw.replace("sslmode=", "ssl=")
        return raw

    @field_validator("ALLOWED_ORIGINS", mode="before")
    @classmethod
    def parse_allowed_origins(cls, value: str | list[str]) -> list[str]:
        return _parse_str_list(value, default=["http://localhost:3000"])

    @field_validator("AI_FALLBACK_PROVIDERS", mode="before")
    @classmethod
    def parse_ai_fallbacks(cls, value: str | list[str]) -> list[str]:
        return [item.lower() for item in _parse_str_list(value, default=[])]

    @field_validator("ADMIN_EMAILS", mode="before")
    @classmethod
    def parse_admin_emails(cls, value: str | list[str]) -> list[str]:
        return [item.lower() for item in _parse_str_list(value, default=[])]

    @property
    def is_r2_ready(self) -> bool:
        endpoint_ok = bool(self.R2_ENDPOINT_URL.strip() or self.R2_ACCOUNT_ID.strip())
        return bool(
            self.R2_ENABLED
            and endpoint_ok
            and self.R2_ACCESS_KEY_ID.strip()
            and self.R2_SECRET_ACCESS_KEY.strip()
            and self.R2_BUCKET_NAME.strip()
            and self.R2_PUBLIC_BASE_URL.strip()
        )

    @property
    def effective_r2_endpoint(self) -> str:
        if self.R2_ENDPOINT_URL.strip():
            return self.R2_ENDPOINT_URL.strip().rstrip("/")
        if self.R2_ACCOUNT_ID.strip():
            return f"https://{self.R2_ACCOUNT_ID.strip()}.r2.cloudflarestorage.com"
        return ""

    @property
    def should_expose_dev_magic_link(self) -> bool:
        if self.AUTH_DEV_EXPOSE_MAGIC_LINK is not None:
            return self.AUTH_DEV_EXPOSE_MAGIC_LINK
        return self.ENVIRONMENT != "production"


@lru_cache
def get_settings() -> Settings:
    """Trả về singleton Settings cho toàn vòng đời tiến trình."""
    return Settings()
