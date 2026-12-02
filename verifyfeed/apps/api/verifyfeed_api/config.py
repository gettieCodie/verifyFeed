from __future__ import annotations

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

_DEV_SECRET = "dev-only-signing-secret-change-me"  # noqa: S105


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: Literal["development", "test", "production"] = "development"
    analysis_mode: Literal["demo", "real"] = "demo"

    database_url: str = "sqlite:///./verifyfeed-dev.db"

    queue_backend: Literal["inline", "celery"] = "inline"
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/1"
    max_attempts: int = 3
    lease_seconds: int = 300

    storage_backend: Literal["local", "s3"] = "local"
    local_storage_dir: str = "./.storage"
    s3_endpoint_url: str | None = None
    s3_bucket: str = "verifyfeed-media"
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    s3_region: str = "us-east-1"
    signed_url_ttl_seconds: int = 600

    public_base_url: str = "http://localhost:8000"
    signing_secret: str = _DEV_SECRET

    # Exact origins only; wildcards are rejected. Extension origins look like
    # chrome-extension://<32-char id>.
    cors_origins: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["http://localhost:5173", "http://localhost:4173"])

    max_upload_bytes: int = 25 * 1024 * 1024
    max_text_chars: int = 20_000
    fetch_timeout_seconds: float = 15.0
    retention_days: int = 30
    # A fact-check request still open after this many hours counts as overdue.
    review_overdue_hours: int = 48
    token_ttl_hours: int = 24 * 7
    allow_registration: bool = True

    @model_validator(mode="before")
    @classmethod
    def _split_origins(cls, values: dict) -> dict:
        raw = values.get("cors_origins") or values.get("CORS_ORIGINS")
        if isinstance(raw, str):
            values["cors_origins"] = [o.strip() for o in raw.split(",") if o.strip()]
        return values

    @model_validator(mode="after")
    def _check(self) -> Settings:
        if not self.signing_secret:
            # An empty value (e.g. copied from .env.example) means "unset".
            self.signing_secret = _DEV_SECRET
        if any("*" in o for o in self.cors_origins):
            raise ValueError("CORS_ORIGINS must list explicit origins; wildcards are not allowed")
        if self.app_env == "production":
            if self.signing_secret == _DEV_SECRET or len(self.signing_secret) < 32:
                raise ValueError("SIGNING_SECRET must be set to a random value of 32+ characters in production")
            if self.database_url.startswith("sqlite"):
                raise ValueError("Production requires PostgreSQL (DATABASE_URL)")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
