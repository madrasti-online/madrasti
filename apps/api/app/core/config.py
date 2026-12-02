from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "madrasti-api"
    environment: str = "development"  # development | staging | production
    allow_simulate_payments: bool = True  # force False in production via env
    allow_demo_login: bool = True  # informational; hub uses VITE_ALLOW_DEMO_LOGIN
    public_site_name: str = "Madrasti"
    database_url: str = "mysql+aiomysql://madrasti:madrasti_local_dev@127.0.0.1:3306/madrasti"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = Field(default="change-me-local-dev-secret-min-32-chars!!")
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 30
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:5173",
    ]
    livekit_enabled: bool = False
    livekit_url: str = "ws://localhost:7880"
    livekit_api_key: str = "devkey"
    livekit_api_secret: str = "secret"
    classroom_teacher_code: str = "TEACH-DEMO-2026"
    classroom_web_url: str = "http://127.0.0.1:3000"

    # Optional SMTP — when smtp_host is set, emails send over SMTP (still logged locally)
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str | None = "Madrasti <noreply@madrasti.online>"
    smtp_starttls: bool = True
    smtp_ssl: bool = False
    hub_public_url: str = "http://127.0.0.1:5173"
    api_public_url: str = "http://127.0.0.1:8000"

    # Payments — leave blank to use local simulate provider
    stripe_secret_key: str | None = None
    stripe_webhook_secret: str | None = None
    stripe_publishable_key: str | None = None
    paypal_client_id: str | None = None
    paypal_client_secret: str | None = None
    paypal_mode: str = "sandbox"  # sandbox | live
    payments_currency: str = "gbp"
    frappe_base_url: str = "http://127.0.0.1:8088"
    frappe_site: str = "hr.madrasti.online"
    frappe_api_key: str | None = None
    frappe_api_secret: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
