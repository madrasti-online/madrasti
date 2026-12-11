"""Quran Foundation integration settings (encrypted secret)."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.platform_setting import PlatformSetting
from app.modules.quran.crypto import (
    credentials_key_configured,
    decrypt_secret,
    encrypt_secret,
    mask_secret,
)

KEYS = {
    "quran_qf_enabled": False,
    "quran_qf_environment": "production",
    "quran_qf_client_id": "",
    "quran_qf_client_secret": "",
    "quran_qf_last_connection_at": "",
    "quran_qf_last_sync_at": "",
    "quran_qf_next_sync_at": "",
    "quran_qf_integration_status": "not_configured",
    "quran_qf_last_error": "",
    "quran_qf_schools_enabled": False,  # central gate — no paid package
    "quran_qf_default_reciter_id": "",
}


async def _get_row(db: AsyncSession, key: str) -> PlatformSetting | None:
    return (
        await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))
    ).scalar_one_or_none()


async def get_raw(db: AsyncSession, key: str) -> str | None:
    row = await _get_row(db, key)
    if row is not None and row.value not in (None, ""):
        return row.value
    # Env fallbacks for non-secret bootstrap
    if key == "quran_qf_environment":
        return settings.quran_qf_environment or "production"
    if key == "quran_qf_client_id":
        return settings.quran_qf_client_id
    if key == "quran_qf_client_secret":
        # Env secret is plaintext for bootstrap only; encrypt on first admin save
        return settings.quran_qf_client_secret
    return None


async def get_bool(db: AsyncSession, key: str, default: bool = False) -> bool:
    val = (await get_raw(db, key) or "").strip().lower()
    if not val:
        return default
    return val in ("1", "true", "yes", "on")


async def upsert(db: AsyncSession, key: str, value: str | None) -> None:
    row = await _get_row(db, key)
    if row is None:
        db.add(PlatformSetting(key=key, value=value))
    else:
        row.value = value
    await db.flush()


async def get_environment(db: AsyncSession) -> str:
    env = (await get_raw(db, "quran_qf_environment") or "production").strip().lower()
    return env if env in ("production", "prelive") else "production"


async def get_config(db: AsyncSession) -> dict[str, Any]:
    env = await get_environment(db)
    client_id = (await get_raw(db, "quran_qf_client_id") or "").strip()
    secret_stored = await get_raw(db, "quran_qf_client_secret")
    secret: str | None = None
    if secret_stored:
        try:
            secret = decrypt_secret(secret_stored)
        except RuntimeError:
            # If key missing, leave secret unavailable
            secret = None
    return {
        "enabled": await get_bool(db, "quran_qf_enabled"),
        "environment": env,
        "client_id": client_id,
        "client_secret": secret,
        "schools_enabled": await get_bool(db, "quran_qf_schools_enabled"),
        "last_connection_at": await get_raw(db, "quran_qf_last_connection_at"),
        "last_sync_at": await get_raw(db, "quran_qf_last_sync_at"),
        "next_sync_at": await get_raw(db, "quran_qf_next_sync_at"),
        "integration_status": await get_raw(db, "quran_qf_integration_status") or "not_configured",
        "last_error": await get_raw(db, "quran_qf_last_error") or "",
        "default_reciter_id": await get_raw(db, "quran_qf_default_reciter_id") or "",
        "credentials_key_configured": credentials_key_configured(),
        "client_secret_configured": bool(secret_stored and str(secret_stored).strip()),
    }


async def public_admin_settings(db: AsyncSession) -> dict[str, Any]:
    """Safe payload for admin UI — never includes secret or tokens."""
    cfg = await get_config(db)
    secret_stored = await get_raw(db, "quran_qf_client_secret")
    masked = None
    if secret_stored:
        try:
            plain = decrypt_secret(secret_stored)
            masked = mask_secret(plain)
        except Exception:
            masked = "••••••••"
    secret_len = 0
    if secret_stored:
        try:
            secret_len = len(decrypt_secret(secret_stored) or "")
        except Exception:
            secret_len = 0
    return {
        "enabled": cfg["enabled"],
        "environment": cfg["environment"],
        "client_id": cfg["client_id"],
        "client_secret_configured": cfg["client_secret_configured"],
        "client_secret_masked": masked,
        "client_secret_length": secret_len,
        "client_secret_looks_truncated": bool(secret_len and secret_len < 20),
        "schools_enabled": cfg["schools_enabled"],
        "last_connection_at": cfg["last_connection_at"],
        "last_sync_at": cfg["last_sync_at"],
        "next_sync_at": cfg["next_sync_at"],
        "integration_status": cfg["integration_status"],
        "last_error": cfg["last_error"],
        "default_reciter_id": cfg["default_reciter_id"],
        "credentials_key_configured": cfg["credentials_key_configured"],
        # Production users not enabled until diagnostics pass — reflected in status
        "module_ready_for_schools": (
            cfg["enabled"]
            and cfg["integration_status"] == "healthy"
            and cfg["environment"] == "production"
            and cfg["client_secret_configured"]
        ),
    }


async def update_settings(db: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
    if "environment" in payload and payload["environment"] is not None:
        env = str(payload["environment"]).strip().lower()
        if env not in ("production", "prelive"):
            raise ValueError("environment must be production or prelive")
        await upsert(db, "quran_qf_environment", env)

    if "client_id" in payload and payload["client_id"] is not None:
        await upsert(db, "quran_qf_client_id", str(payload["client_id"]).strip())

    if "client_secret" in payload:
        secret = payload["client_secret"]
        # Empty string means leave unchanged
        if secret is not None and str(secret).strip() != "":
            secret_clean = str(secret).strip()
            if len(secret_clean) < 20:
                raise RuntimeError(
                    "Client Secret looks too short. Paste the full Client Secret from the "
                    "Quran Foundation Developer Console (Backend/server app)."
                )
            # Encryption key auto-provisions server-side; Client Secret is entered only in the UI
            await upsert(db, "quran_qf_client_secret", encrypt_secret(secret_clean))

    if "enabled" in payload and payload["enabled"] is not None:
        # Do not allow enable when integration unhealthy
        want = bool(payload["enabled"])
        status = await get_raw(db, "quran_qf_integration_status") or "not_configured"
        if want and status != "healthy":
            raise RuntimeError(
                "Cannot enable Quran integration until mandatory Production diagnostics pass"
            )
        await upsert(db, "quran_qf_enabled", "true" if want else "false")

    if "schools_enabled" in payload and payload["schools_enabled"] is not None:
        want = bool(payload["schools_enabled"])
        enabled = await get_bool(db, "quran_qf_enabled")
        status = await get_raw(db, "quran_qf_integration_status") or "not_configured"
        if want and (not enabled or status != "healthy"):
            raise RuntimeError("Enable healthy Quran integration before enabling for schools")
        await upsert(db, "quran_qf_schools_enabled", "true" if want else "false")

    if "default_reciter_id" in payload and payload["default_reciter_id"] is not None:
        await upsert(db, "quran_qf_default_reciter_id", str(payload["default_reciter_id"]).strip())

    await db.commit()
    return await public_admin_settings(db)


async def set_connection_ok(db: AsyncSession) -> None:
    now = datetime.now(timezone.utc).isoformat()
    await upsert(db, "quran_qf_last_connection_at", now)
    await db.commit()


async def set_integration_status(db: AsyncSession, status: str, error: str = "") -> None:
    await upsert(db, "quran_qf_integration_status", status)
    await upsert(db, "quran_qf_last_error", error[:2000] if error else "")
    await db.commit()


async def set_sync_timestamps(db: AsyncSession, *, ok: bool, error: str = "") -> None:
    now = datetime.now(timezone.utc)
    await upsert(db, "quran_qf_last_sync_at", now.isoformat())
    await upsert(db, "quran_qf_next_sync_at", (now + timedelta(hours=24)).isoformat())
    if not ok and error:
        await upsert(db, "quran_qf_last_error", error[:2000])
    await db.commit()


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, default=str)
