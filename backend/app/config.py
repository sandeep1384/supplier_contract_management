"""Application settings, read from environment variables (or a local .env file)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://renewals:renewals@localhost:5433/renewals"

    # Demo sign-in only. Replace with SSO (NFR-03) before any real use.
    jwt_secret: str = "change-me-to-a-long-random-string-for-demo-only"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480

    # Demo mode reads the business date from app_settings so a renewal cycle can be replayed.
    demo_mode: bool = True
    scheduler_enabled: bool = False
    scheduler_hour: int = 6

    # Shared Procurement mailbox that receives every renewal alert.
    procurement_mailbox: str = "procurement@northstar.example"

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
