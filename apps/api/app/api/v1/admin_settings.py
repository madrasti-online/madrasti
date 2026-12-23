from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.services import connection_tests
from app.services.platform_settings import list_settings_for_admin, upsert_settings

router = APIRouter(prefix="/admin/settings", tags=["admin-settings"])


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


class SettingsUpdate(BaseModel):
    settings: dict[str, str | None] = Field(default_factory=dict)


@router.get("")
async def get_settings(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    rows = await list_settings_for_admin(db)
    return {
        "settings": rows,
        "groups": [
            {"id": "smtp", "label": "SMTP server"},
            {"id": "email", "label": "From emails (custom mailboxes)"},
            {"id": "payments", "label": "Payments (Stripe, PayPal, bank wire)"},
            {"id": "oauth", "label": "Social login (Google, Facebook, Apple)"},
            {"id": "access", "label": "Access rules (free Quran by country)"},
        ],
    }


@router.get("/geoip")
async def geoip_status(user: User = Depends(get_current_user)) -> dict[str, Any]:
    """Is the country database installed? Without it nobody can be detected as 'from a free country'."""
    _require_admin(user)
    from app.services import geo

    ready = geo.db_path().exists() and geo._open() is not None  # noqa: SLF001
    return {"ready": bool(ready)}


@router.put("")
async def put_settings(
    payload: SettingsUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from app.services.bank_wire import BANK_KEYS, bank_details_problem
    from app.services.platform_settings import payment_config_dict

    if any(key in payload.settings for key in BANK_KEYS) or "bank_wire_enabled" in payload.settings:
        current = await payment_config_dict(db)
        merged = {**current, **{key: value for key, value in payload.settings.items() if key in current or key in BANK_KEYS}}
        enabled = str(merged.get("bank_wire_enabled") or "").strip().lower() in ("1", "true", "yes", "on")
        problem = bank_details_problem(merged)
        if enabled and problem:
            raise HTTPException(status_code=400, detail=problem)
        if problem and any(str(payload.settings.get(key) or "").strip() for key in BANK_KEYS if key in payload.settings):
            raise HTTPException(status_code=400, detail=problem)
    await upsert_settings(db, payload.settings)
    from app.services.email import refresh_email_runtime

    await refresh_email_runtime(db)
    rows = await list_settings_for_admin(db)
    return {"ok": True, "settings": rows}


class EmailTestBody(BaseModel):
    mailbox: str = Field(default="noreply")
    to_email: str = Field(min_length=3, max_length=255)


class MailboxItem(BaseModel):
    id: str = Field(default="", max_length=32)
    label: str = Field(min_length=1, max_length=80)
    address: str = Field(min_length=3, max_length=255)
    username: str = Field(default="", max_length=255)
    password: str | None = Field(default=None, max_length=512)


class MailboxesUpdate(BaseModel):
    mailboxes: list[MailboxItem] = Field(default_factory=list)


@router.get("/currencies")
async def get_currencies(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from app.services.currency import catalog_public, default_currency, enabled_currencies

    return {
        "catalog": catalog_public(),
        "enabled": await enabled_currencies(db),
        "default": await default_currency(db),
    }


@router.get("/mailboxes")
async def get_mailboxes(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from app.services.mailboxes import list_mailboxes

    return {"mailboxes": await list_mailboxes(db)}


@router.put("/mailboxes")
async def put_mailboxes(
    payload: MailboxesUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from app.services.mailboxes import save_mailboxes

    try:
        boxes = await save_mailboxes(db, [m.model_dump() for m in payload.mailboxes])
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return {"ok": True, "mailboxes": boxes}


@router.post("/test/{provider}")
async def test_provider(
    provider: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    providers = {
        "stripe": connection_tests.test_stripe,
        "paypal": connection_tests.test_paypal,
        "google": connection_tests.test_google,
        "facebook": connection_tests.test_facebook,
        "apple": connection_tests.test_apple,
        "bank_wire": connection_tests.test_bank_wire,
        "smtp": connection_tests.test_smtp,
    }
    fn = providers.get(provider)
    if fn is None:
        raise HTTPException(status_code=404, detail="Unknown provider")
    return await fn(db)


@router.post("/test-email")
async def test_email_send(
    payload: EmailTestBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Send a short test message using SMTP + selected from mailbox credentials."""
    _require_admin(user)
    from app.services.email import send_email
    from app.services.mailboxes import mailbox_ids, resolve_from_address, smtp_config_for_mailbox

    mailbox = (payload.mailbox or "noreply").strip().lower()
    ids = await mailbox_ids(db)
    if mailbox not in ids:
        raise HTTPException(status_code=400, detail="Unknown mailbox")
    to = payload.to_email.strip()
    if "@" not in to:
        raise HTTPException(status_code=400, detail="Invalid to_email")
    from_addr = await resolve_from_address(db, mailbox)
    smtp = await smtp_config_for_mailbox(db, mailbox)
    if not (smtp.get("host") or "").strip():
        return {"ok": False, "detail": "Set SMTP host first, then username/password on this from-email (or the default SMTP login)", "from": from_addr}
    if not (smtp.get("user") or "").strip():
        return {
            "ok": False,
            "detail": "Set SMTP username + password on this from-email (or a default SMTP login under SMTP server)",
            "from": from_addr,
        }
    result = send_email(
        to=to,
        subject=f"[Madrasti test] {mailbox} mailbox",
        body=(
            f"<p>This is a test email from the <strong>{mailbox}</strong> mailbox.</p>"
            f"<p>From: {from_addr}</p>"
            f"<p>— Madrasti Platform settings</p>"
        ),
        from_addr=from_addr,
        smtp=smtp,
    )
    return {
        "ok": bool(result.get("ok")),
        "detail": f"Sent via {result.get('channel')} from {from_addr}" if result.get("ok") else f"Failed ({result.get('channel')})",
        "from": from_addr,
        "mailbox": mailbox,
        "to": to,
        "channel": result.get("channel"),
    }


@router.get("/readiness")
async def go_live_readiness(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    """Checklist for staging/production soft-launch."""
    _require_admin(user)
    from sqlalchemy import select

    from app.core.config import settings
    from app.models import SeoSettings
    from app.services.platform_settings import get_bool, get_raw, payment_config_dict
    from app.services.payments import available_providers, use_payment_config

    use_payment_config(await payment_config_dict(db))
    providers = available_providers()
    configured_pay = [p["id"] for p in providers if p.get("configured") and p["id"] != "simulate"]
    seo = (await db.execute(select(SeoSettings).limit(1))).scalar_one_or_none()
    indexnow_ok = bool(seo and (seo.indexnow_key or "").strip())
    google_ok = await get_bool(db, "google_oauth_enabled") and bool(await get_raw(db, "google_client_id"))

    checks = [
        {
            "id": "environment",
            "ok": settings.environment in ("staging", "production"),
            "detail": f"ENVIRONMENT={settings.environment}",
        },
        {
            "id": "jwt_secret",
            "ok": len(settings.jwt_secret) >= 32 and "change-me" not in settings.jwt_secret,
            "detail": "JWT_SECRET must be unique and ≥32 chars",
        },
        {
            "id": "hub_url",
            "ok": settings.hub_public_url.startswith("https://") or settings.environment == "development",
            "detail": settings.hub_public_url,
        },
        {
            "id": "api_url",
            "ok": settings.api_public_url.startswith("https://") or settings.environment == "development",
            "detail": settings.api_public_url,
        },
        {
            "id": "payments",
            "ok": len(configured_pay) > 0,
            "detail": f"Configured: {', '.join(configured_pay) or 'none'}",
        },
        {
            "id": "simulate_disabled_in_prod",
            "ok": settings.environment != "production" or not settings.allow_simulate_payments,
            "detail": f"allow_simulate_payments={settings.allow_simulate_payments}",
        },
        {
            "id": "google_oauth",
            "ok": google_ok,
            "detail": "Optional but recommended",
        },
        {
            "id": "indexnow",
            "ok": indexnow_ok,
            "detail": "IndexNow key set" if indexnow_ok else "Missing IndexNow key (SEO page)",
        },
    ]

    ready = all(c["ok"] for c in checks if c["id"] not in ("google_oauth", "indexnow"))
    return {
        "ready_for_soft_launch": ready,
        "environment": settings.environment,
        "checks": checks,
        "payment_providers": providers,
    }
