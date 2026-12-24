from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_API_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_API_ROOT / ".env"), str(_API_ROOT / ".env.study.local")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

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
    # Lovable editor / Expo web preview. Native iOS/Android calls do not use CORS.
    cors_origin_regex: str = r"https://([a-z0-9-]+\.)*(lovable\.app|lovable\.dev|lovableproject\.com)"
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
    engagement_credentials_key: str | None = None

    # Quran Foundation (reuse — credentials prefer admin UI / encrypted platform_settings)
    quran_qf_credentials_key: str | None = None
    quran_qf_environment: str = "production"  # production | prelive
    quran_qf_client_id: str | None = None
    quran_qf_client_secret: str | None = None

    # Self Study — disabled by default; unfinished surfaces stay flagged off
    self_study_module_enabled: bool = False
    self_study_public_assessment_enabled: bool = False
    self_study_paid_checkout_enabled: bool = False
    self_study_quran_enabled: bool = False
    self_study_mobile_iap_enabled: bool = False
    self_study_test_account_emails: str = ""  # comma-separated; empty = any auth user when module on
    # Accounts that always see BOTH the Self-study menu and School homework (QA / demo accounts).
    self_study_menu_both_emails: str = "student@madrasti.online"
    self_study_assessment_session_ttl_hours: int = 48
    self_study_assessment_rate_limit_per_hour: int = 20

    # Interactive Learning (/study) — disabled by default; allowlist only
    study_module_enabled: bool = False
    study_paid_generation_enabled: bool = False
    study_test_account_emails: str = ""  # comma-separated emails
    study_school_surfaces_enabled: bool = False
    study_deepseek_api_key: str | None = None
    study_deepseek_base_url: str = "https://api.deepseek.com"
    study_deepseek_model: str = "deepseek-flash"
    study_deepseek_timeout_seconds: int = 120
    study_deepseek_max_retries: int = 2
    study_recraft_api_key: str | None = None
    study_recraft_base_url: str = "https://external.api.recraft.ai/v1"
    study_recraft_model: str = "recraftv4_1"
    study_recraft_timeout_seconds: int = 120
    # xAI Grok image generation (preferred over Recraft for Run 01+ illustrations)
    study_xai_api_key: str | None = None  # or fall back to XAI_API_KEY via providers
    study_xai_base_url: str = "https://api.x.ai/v1"
    study_xai_image_model: str = "grok-imagine-image-2.0"
    study_xai_timeout_seconds: int = 120
    study_xai_image_quality: str = "low"  # low | medium | auto
    study_image_provider: str = "grok"  # grok | recraft
    # Deepgram STT — Nova-3 supports Arabic (`ar`). TTS has no Arabic voice catalog → keep manual uploads.
    study_deepgram_api_key: str | None = None
    study_deepgram_base_url: str = "https://api.deepgram.com"
    study_deepgram_model: str = "nova-3"
    study_deepgram_language: str = "ar"
    study_deepgram_enabled: bool = False
    study_deepgram_timeout_seconds: int = 60
    study_deepgram_max_retries: int = 2
    study_deepgram_daily_limit: int = 0  # 0 = unlimited until admin sets
    study_deepgram_monthly_limit: int = 0
    # DeepInfra Arabic TTS (e.g. ResembleAI/chatterbox-multilingual — language_code=ar)
    study_deepinfra_api_key: str | None = None
    study_deepinfra_base_url: str = "https://api.deepinfra.com"
    study_deepinfra_tts_model: str = "ResembleAI/chatterbox-multilingual"
    study_deepinfra_tts_language: str = "ar"
    study_deepinfra_tts_output_format: str = "mp3"
    study_deepinfra_tts_voice_id: str | None = None
    study_deepinfra_tts_enabled: bool = False
    study_deepinfra_timeout_seconds: int = 120
    study_deepinfra_max_cost_usd: float = 0.05
    study_deepinfra_daily_limit_usd: float = 0.0  # 0 = use generation budget only
    study_deepinfra_monthly_limit_usd: float = 0.0
    # ElevenLabs Arabic TTS (admin-selected voice_id; Multilingual v2 recommended for MSA)
    study_elevenlabs_api_key: str | None = None
    study_elevenlabs_base_url: str = "https://api.elevenlabs.io"
    study_elevenlabs_tts_model: str = "eleven_multilingual_v2"
    study_elevenlabs_tts_voice_id: str | None = None
    study_elevenlabs_tts_voice_name: str | None = None
    study_elevenlabs_tts_output_format: str = "mp3_44100_128"
    study_elevenlabs_tts_enabled: bool = False
    study_elevenlabs_timeout_seconds: int = 120
    # Preferred school/lab TTS engine when multiple providers are configured
    study_tts_provider: str = "deepinfra"  # deepinfra | elevenlabs
    study_generation_budget_usd: float = 0.0
    study_duplicate_similarity_threshold: float = 0.86

    # Quran Foundation Content API — dedicated credential encryption key (NOT jwt_secret)
    quran_qf_credentials_key: str | None = None  # Fernet key or long secret → QURAN_QF_CREDENTIALS_KEY
    quran_qf_environment: str = "production"  # production | prelive
    quran_qf_client_id: str | None = None
    quran_qf_client_secret: str | None = None  # prefer admin UI encrypted storage


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
