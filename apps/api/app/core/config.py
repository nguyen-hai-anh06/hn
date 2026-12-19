import json
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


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
        if isinstance(value, list):
            return [origin.strip() for origin in value if origin.strip()]
        raw = value.strip()
        if not raw:
            return ["http://localhost:3000"]
        if raw.startswith("["):
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                return [str(origin).strip() for origin in parsed if str(origin).strip()]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Trả về singleton Settings cho toàn vòng đời tiến trình."""
    return Settings()
