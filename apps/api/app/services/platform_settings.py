"""DB-backed platform settings with .env fallback. Secrets masked for admin GET."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.platform_setting import PlatformSetting

# Keys admins can edit. Values fall back to env/config when DB empty.
SETTING_META: dict[str, dict] = {
    # Payments
    "stripe_enabled": {"group": "payments", "label": "Enable Stripe", "secret": False},
    "stripe_secret_key": {"group": "payments", "label": "Stripe secret key", "secret": True},
    "stripe_publishable_key": {"group": "payments", "label": "Stripe publishable key", "secret": False},
    "stripe_webhook_secret": {"group": "payments", "label": "Stripe webhook secret", "secret": True},
    "paypal_enabled": {"group": "payments", "label": "Enable PayPal", "secret": False},
    "paypal_client_id": {"group": "payments", "label": "PayPal client ID", "secret": False},
    "paypal_client_secret": {"group": "payments", "label": "PayPal client secret", "secret": True},
    "paypal_mode": {"group": "payments", "label": "PayPal mode (sandbox|live)", "secret": False},
    "payments_currency": {"group": "payments", "label": "Default currency", "secret": False},
    "payments_currencies": {
        "group": "payments",
        "label": "Allowed currencies (JSON array)",
        "secret": False,
    },
    "bank_wire_enabled": {"group": "payments", "label": "Enable bank wire", "secret": False},
    "bank_account_name": {"group": "payments", "label": "Bank account name", "secret": False},
    "bank_name": {"group": "payments", "label": "Bank name", "secret": False},
    "bank_sort_code": {"group": "payments", "label": "Sort code", "secret": False},
    "bank_account_number": {"group": "payments", "label": "Account number", "secret": False},
    "bank_iban": {"group": "payments", "label": "IBAN", "secret": False},
    "bank_bic": {"group": "payments", "label": "BIC/SWIFT", "secret": False},
    "bank_instructions": {"group": "payments", "label": "Wire payment instructions", "secret": False},
    # OAuth
    "google_oauth_enabled": {"group": "oauth", "label": "Enable Google login", "secret": False},
    "google_client_id": {"group": "oauth", "label": "Google client ID", "secret": False},
    "google_client_secret": {"group": "oauth", "label": "Google client secret", "secret": True},
    "facebook_oauth_enabled": {"group": "oauth", "label": "Enable Facebook login", "secret": False},
    "facebook_app_id": {"group": "oauth", "label": "Facebook app ID", "secret": False},
    "facebook_app_secret": {"group": "oauth", "label": "Facebook app secret", "secret": True},
    "apple_oauth_enabled": {"group": "oauth", "label": "Enable Apple login", "secret": False},
    "apple_client_id": {"group": "oauth", "label": "Apple Services ID", "secret": False},
    "apple_team_id": {"group": "oauth", "label": "Apple Team ID", "secret": False},
    "apple_key_id": {"group": "oauth", "label": "Apple Key ID", "secret": False},
    "apple_private_key": {"group": "oauth", "label": "Apple private key (PEM)", "secret": True},
    # SMTP (shared server; per-mailbox login lives in email_mailboxes_json)
    "smtp_host": {"group": "smtp", "label": "SMTP host", "secret": False},
    "smtp_port": {"group": "smtp", "label": "SMTP port", "secret": False},
    "smtp_user": {"group": "smtp", "label": "Default SMTP username (fallback)", "secret": False},
    "smtp_password": {"group": "smtp", "label": "Default SMTP password (fallback)", "secret": True},
    "smtp_starttls": {"group": "smtp", "label": "Use STARTTLS", "secret": False},
    "smtp_ssl": {"group": "smtp", "label": "Use SSL (SMTPS)", "secret": False},
    # From addresses (+ per-mailbox username/password in JSON — treat as secret)
    "email_mailboxes_json": {"group": "email", "label": "From email list (JSON)", "secret": True},
    "email_from_noreply": {"group": "email", "label": "No-reply from address", "secret": False},
    "email_from_payment": {"group": "email", "label": "Payment from address", "secret": False},
    "email_from_hello": {"group": "email", "label": "Hello from address", "secret": False},
    "email_from_news": {"group": "email", "label": "News from address", "secret": False},
    "email_from_support": {"group": "email", "label": "Support from address", "secret": False},
    # Access rules
    "free_quran_countries": {
        "group": "access",
        "label": "Countries where students get Quran free (ISO codes, comma separated)",
        "secret": False,
    },
    "free_app_demo": {
        "group": "access",
        "label": "Free app demo (JSON: lessons and Quran chapters)",
        "secret": False,
    },
}

ENV_FALLBACK: dict[str, str | None] = {
    "stripe_secret_key": settings.stripe_secret_key,
    "stripe_publishable_key": settings.stripe_publishable_key,
    "stripe_webhook_secret": settings.stripe_webhook_secret,
    "paypal_client_id": settings.paypal_client_id,
    "paypal_client_secret": settings.paypal_client_secret,
    "paypal_mode": settings.paypal_mode,
    "payments_currency": settings.payments_currency,
    "payments_currencies": '["usd","cad","eur","gbp","sek","nok"]',
    "smtp_host": settings.smtp_host,
    "smtp_port": str(settings.smtp_port) if settings.smtp_port else "587",
    "smtp_user": settings.smtp_user,
    "smtp_password": settings.smtp_password,
    "smtp_starttls": "true" if settings.smtp_starttls else "false",
    "smtp_ssl": "true" if settings.smtp_ssl else "false",
    "email_from_noreply": settings.smtp_from or "Madrasti <noreply@madrasti.online>",
    "email_from_payment": "Madrasti Payments <payment@madrasti.online>",
    "email_from_hello": "Madrasti <hello@madrasti.online>",
    "email_from_news": "Madrasti News <news@madrasti.online>",
    "email_from_support": "Madrasti Support <support@madrasti.online>",
}


def _mask(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 8:
        return "••••••••"
    return f"{value[:4]}…{value[-4:]}"


async def _db_map(db: AsyncSession) -> dict[str, str | None]:
    rows = (await db.execute(select(PlatformSetting))).scalars().all()
    return {r.key: r.value for r in rows}


async def get_raw(db: AsyncSession, key: str) -> str | None:
    row = (
        await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))
    ).scalar_one_or_none()
    if row is not None and row.value not in (None, ""):
        return row.value
    return ENV_FALLBACK.get(key)


async def get_bool(db: AsyncSession, key: str, default: bool = False) -> bool:
    val = (await get_raw(db, key) or "").strip().lower()
    if not val:
        return default
    return val in ("1", "true", "yes", "on")


async def list_settings_for_admin(db: AsyncSession) -> list[dict]:
    db_vals = await _db_map(db)
    out: list[dict] = []
    for key, meta in SETTING_META.items():
        raw = db_vals.get(key)
        if raw in (None, ""):
            raw = ENV_FALLBACK.get(key)
        secret = bool(meta["secret"])
        out.append(
            {
                "key": key,
                "label": meta["label"],
                "group": meta["group"],
                "secret": secret,
                "configured": bool(raw and str(raw).strip()),
                "value": None if secret else (raw or ""),
                "masked_value": _mask(str(raw)) if secret and raw else (raw or ""),
                "has_db_override": key in db_vals and db_vals[key] not in (None, ""),
            }
        )
    return out


async def upsert_settings(db: AsyncSession, updates: dict[str, str | None]) -> None:
    for key, value in updates.items():
        if key not in SETTING_META:
            continue
        # Empty string on secret fields means "leave unchanged"
        if SETTING_META[key]["secret"] and (value is None or value == ""):
            continue
        row = (
            await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))
        ).scalar_one_or_none()
        if row is None:
            db.add(PlatformSetting(key=key, value=value))
        else:
            row.value = value
    await db.commit()


PAYMENT_KEYS = [
    "stripe_enabled",
    "stripe_secret_key",
    "stripe_publishable_key",
    "stripe_webhook_secret",
    "paypal_enabled",
    "paypal_client_id",
    "paypal_client_secret",
    "paypal_mode",
    "payments_currency",
    "bank_wire_enabled",
    "bank_account_name",
    "bank_name",
    "bank_sort_code",
    "bank_account_number",
    "bank_iban",
    "bank_bic",
    "bank_instructions",
]


async def payment_config_dict(db: AsyncSession) -> dict[str, str | None]:
    return {k: await get_raw(db, k) for k in PAYMENT_KEYS}


async def public_oauth_providers(db: AsyncSession) -> list[dict]:
    providers = []
    if await get_bool(db, "google_oauth_enabled") and await get_raw(db, "google_client_id"):
        providers.append({"id": "google", "label": "Google", "configured": True})
    else:
        providers.append({"id": "google", "label": "Google", "configured": False})
    if await get_bool(db, "facebook_oauth_enabled") and await get_raw(db, "facebook_app_id"):
        providers.append({"id": "facebook", "label": "Facebook", "configured": True})
    else:
        providers.append({"id": "facebook", "label": "Facebook", "configured": False})
    if await get_bool(db, "apple_oauth_enabled") and await get_raw(db, "apple_client_id"):
        providers.append({"id": "apple", "label": "Apple", "configured": True})
    else:
        providers.append({"id": "apple", "label": "Apple", "configured": False})
    return providers
