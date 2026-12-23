"""Test connections for payment + OAuth credentials."""

from __future__ import annotations

import time
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.platform_settings import get_raw


async def test_stripe(db: AsyncSession) -> dict[str, Any]:
    key = (await get_raw(db, "stripe_secret_key") or "").strip()
    if not key:
        return {"ok": False, "provider": "stripe", "detail": "Stripe secret key not set"}
    try:
        import stripe

        stripe.api_key = key
        bal = stripe.Balance.retrieve()
        mode = "live" if key.startswith("sk_live_") else "test" if key.startswith("sk_test_") else "unknown"
        return {
            "ok": True,
            "provider": "stripe",
            "detail": f"Connected ({mode}). Available currencies: {', '.join(sorted({b.currency for b in bal.available})) or 'n/a'}",
        }
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": "stripe", "detail": str(exc)}


async def test_paypal(db: AsyncSession) -> dict[str, Any]:
    client_id = (await get_raw(db, "paypal_client_id") or "").strip()
    secret = (await get_raw(db, "paypal_client_secret") or "").strip()
    mode = (await get_raw(db, "paypal_mode") or "sandbox").strip().lower()
    if not client_id or not secret:
        return {"ok": False, "provider": "paypal", "detail": "PayPal client ID/secret not set"}
    base = "https://api-m.paypal.com" if mode == "live" else "https://api-m.sandbox.paypal.com"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.post(
                f"{base}/v1/oauth2/token",
                data={"grant_type": "client_credentials"},
                auth=(client_id, secret),
            )
        if res.status_code >= 400:
            return {"ok": False, "provider": "paypal", "detail": f"HTTP {res.status_code}: {res.text[:200]}"}
        data = res.json()
        return {
            "ok": True,
            "provider": "paypal",
            "detail": f"Connected ({mode}). Token type: {data.get('token_type', 'Bearer')}",
        }
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": "paypal", "detail": str(exc)}


async def test_google(db: AsyncSession) -> dict[str, Any]:
    from app.core.config import settings

    client_id = (await get_raw(db, "google_client_id") or "").strip()
    secret = (await get_raw(db, "google_client_secret") or "").strip()
    if not client_id or not secret:
        return {"ok": False, "provider": "google", "detail": "Google client ID/secret not set"}
    redirect_uri = f"{settings.api_public_url.rstrip('/')}/api/v1/auth/oauth/google/callback"
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": "madrasti-connection-test",
                    "client_id": client_id,
                    "client_secret": secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
        data = res.json()
        err = (data.get("error") or "").lower()
        # invalid_grant / invalid_request means client credentials were accepted
        if err in ("invalid_grant", "invalid_request", "redirect_uri_mismatch"):
            return {
                "ok": True,
                "provider": "google",
                "detail": f"Client credentials look valid ({err}). Set redirect URI in Google Cloud Console.",
            }
        if err == "invalid_client":
            return {"ok": False, "provider": "google", "detail": "Invalid Google client ID or secret"}
        return {"ok": False, "provider": "google", "detail": data.get("error_description") or res.text[:200]}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": "google", "detail": str(exc)}


async def test_facebook(db: AsyncSession) -> dict[str, Any]:
    app_id = (await get_raw(db, "facebook_app_id") or "").strip()
    secret = (await get_raw(db, "facebook_app_secret") or "").strip()
    if not app_id or not secret:
        return {"ok": False, "provider": "facebook", "detail": "Facebook app ID/secret not set"}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            res = await client.get(
                "https://graph.facebook.com/oauth/access_token",
                params={
                    "client_id": app_id,
                    "client_secret": secret,
                    "grant_type": "client_credentials",
                },
            )
        data = res.json()
        if res.status_code >= 400 or data.get("error"):
            err = data.get("error") or {}
            return {
                "ok": False,
                "provider": "facebook",
                "detail": err.get("message") if isinstance(err, dict) else str(err) or res.text[:200],
            }
        return {"ok": True, "provider": "facebook", "detail": "App access token obtained — credentials OK"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": "facebook", "detail": str(exc)}


async def test_apple(db: AsyncSession) -> dict[str, Any]:
    client_id = (await get_raw(db, "apple_client_id") or "").strip()
    team_id = (await get_raw(db, "apple_team_id") or "").strip()
    key_id = (await get_raw(db, "apple_key_id") or "").strip()
    private_key = (await get_raw(db, "apple_private_key") or "").strip()
    missing = [n for n, v in [
        ("client_id", client_id),
        ("team_id", team_id),
        ("key_id", key_id),
        ("private_key", private_key),
    ] if not v]
    if missing:
        return {"ok": False, "provider": "apple", "detail": f"Missing: {', '.join(missing)}"}
    try:
        from jose import jwt as jose_jwt

        now = int(time.time())
        client_secret = jose_jwt.encode(
            {
                "iss": team_id,
                "iat": now,
                "exp": now + 86000,
                "aud": "https://appleid.apple.com",
                "sub": client_id,
            },
            private_key,
            algorithm="ES256",
            headers={"kid": key_id},
        )
        if not client_secret:
            return {"ok": False, "provider": "apple", "detail": "Failed to build Apple client secret"}
        return {
            "ok": True,
            "provider": "apple",
            "detail": "Apple client secret JWT generated — key material looks valid",
        }
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "provider": "apple", "detail": str(exc)}


async def test_bank_wire(db: AsyncSession) -> dict[str, Any]:
    from app.services.bank_wire import bank_details_problem
    from app.services.platform_settings import payment_config_dict

    cfg = await payment_config_dict(db)
    enabled = (cfg.get("bank_wire_enabled") or "").strip().lower() in ("1", "true", "yes", "on")
    if not enabled:
        return {"ok": False, "provider": "bank_wire", "detail": "Bank transfer is not enabled"}
    problem = bank_details_problem(cfg)
    if problem:
        return {"ok": False, "provider": "bank_wire", "detail": problem}
    name = (cfg.get("bank_account_name") or "").strip()
    bank = (cfg.get("bank_name") or "").strip()
    return {"ok": True, "provider": "bank_wire", "detail": f"Bank transfer ready for {name} at {bank}"}


async def test_smtp(db: AsyncSession) -> dict[str, Any]:
    from app.services.mailboxes import resolve_from_address, smtp_config_from_db
    from app.services.email import send_email

    cfg = await smtp_config_from_db(db)
    if not (cfg.get("host") or "").strip():
        return {"ok": False, "provider": "smtp", "detail": "SMTP host not set"}
    from_addr = await resolve_from_address(db, "noreply")
    to = (cfg.get("user") or "").strip() or "admin@madrasti.online"
    # Validate login without requiring a successful delivery when credentials work
    try:
        import smtplib

        host = cfg["host"]
        port = int(cfg["port"] or 587)
        user = (cfg.get("user") or "").strip()
        password = cfg.get("password") or ""
        if cfg.get("ssl"):
            with smtplib.SMTP_SSL(host, port, timeout=20) as client:
                if user:
                    client.login(user, password)
        else:
            with smtplib.SMTP(host, port, timeout=20) as client:
                client.ehlo()
                if cfg.get("starttls", True):
                    client.starttls()
                    client.ehlo()
                if user:
                    client.login(user, password)
        return {
            "ok": True,
            "provider": "smtp",
            "detail": f"SMTP login OK — {host}:{port} · from {from_addr} (probe to {to})",
        }
    except Exception as exc:  # noqa: BLE001
        # Still try log-path send so soft-launch can see channel
        result = send_email(
            to=to,
            subject="Madrasti SMTP test",
            body="SMTP connection test from Platform settings.",
            from_addr=from_addr,
            smtp=cfg,
        )
        return {
            "ok": False,
            "provider": "smtp",
            "detail": f"{exc} · fallback channel={result.get('channel')}",
        }
