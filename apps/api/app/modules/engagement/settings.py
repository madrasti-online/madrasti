"""Encrypted Chatwoot + AI + channel settings. Secrets never returned raw."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.engagement import EngagementSetting
from app.modules.engagement.crypto import decrypt_secret, encrypt_secret

SECRET_KEYS = {"api_access_token", "agent_bot_secret"}
BOOL_DEFAULTS = {
    "integration_enabled": False,
    "ai_global_enabled": True,
    "emergency_stop": False,
    "human_takeover_stops_ai": True,
    "escalate_on_ai_failure": True,
}
STR_DEFAULTS = {
    "base_url": "https://chat.menasim.com",
    "account_id": "",
    "webhook_path": "/api/v1/webhooks/chatwoot",
    "agent_instructions": "",
    "supported_languages": "ar,en,de,fr,nl,sv,es,it,da,nb,tr,ur",
    "deepseek_model": "",
    "daily_spend_usd": "5",
    "monthly_spend_usd": "80",
    "max_response_chars": "1800",
}
CHANNEL_KEYS = ("whatsapp", "messenger", "instagram", "tiktok", "website", "api", "email")


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


async def _map(db: AsyncSession) -> dict[str, str | None]:
    rows = (await db.execute(select(EngagementSetting))).scalars().all()
    return {r.key: r.value for r in rows}


async def _put(db: AsyncSession, key: str, value: str | None) -> None:
    row = await db.get(EngagementSetting, key)
    if row is None:
        db.add(EngagementSetting(key=key, value=value))
    else:
        row.value = value


async def get_private(db: AsyncSession) -> dict[str, Any]:
    stored = await _map(db)
    out: dict[str, Any] = {**STR_DEFAULTS, **{k: BOOL_DEFAULTS[k] for k in BOOL_DEFAULTS}}
    for k, default in STR_DEFAULTS.items():
        if stored.get(k) not in (None, ""):
            out[k] = stored[k]
    for k, default in BOOL_DEFAULTS.items():
        raw = stored.get(k)
        if raw is not None and str(raw).strip() != "":
            out[k] = str(raw).lower() in ("1", "true", "yes", "on")
    out["api_access_token"] = decrypt_secret(stored.get("api_access_token"))
    out["agent_bot_secret"] = decrypt_secret(stored.get("agent_bot_secret"))
    channels = {}
    raw_ch = stored.get("channels_json")
    if raw_ch:
        try:
            parsed = json.loads(raw_ch)
            if isinstance(parsed, dict):
                channels = parsed
        except json.JSONDecodeError:
            channels = {}
    out["channels"] = _normalize_channels(channels)
    out["last_check_at"] = stored.get("last_check_at")
    out["last_check_ok"] = stored.get("last_check_ok")
    out["last_check_error"] = stored.get("last_check_error")
    out["website_inbox_id"] = stored.get("website_inbox_id") or ""
    out["website_token"] = stored.get("website_token") or ""
    return out


def _normalize_channels(raw: dict) -> dict[str, dict[str, Any]]:
    out = {}
    for key in CHANNEL_KEYS:
        item = raw.get(key) if isinstance(raw.get(key), dict) else {}
        out[key] = {
            "enabled": bool(item.get("enabled", False)),
            "ai_mode": str(item.get("ai_mode") or "approval"),  # auto | approval | human
            "greeting": str(item.get("greeting") or ""),
            "languages": str(item.get("languages") or ""),
            "business_hours": str(item.get("business_hours") or ""),
            "inbox_id": str(item.get("inbox_id") or ""),
        }
    return out


async def get_public(db: AsyncSession) -> dict[str, Any]:
    priv = await get_private(db)
    return {
        "base_url": priv["base_url"],
        "account_id": priv["account_id"],
        "api_access_token_set": bool(priv.get("api_access_token")),
        "agent_bot_secret_set": bool(priv.get("agent_bot_secret")),
        "integration_enabled": priv["integration_enabled"],
        "ai_global_enabled": priv["ai_global_enabled"],
        "emergency_stop": priv["emergency_stop"],
        "human_takeover_stops_ai": priv["human_takeover_stops_ai"],
        "escalate_on_ai_failure": priv["escalate_on_ai_failure"],
        "agent_instructions": priv["agent_instructions"],
        "supported_languages": priv["supported_languages"],
        "deepseek_model": priv["deepseek_model"],
        "daily_spend_usd": priv["daily_spend_usd"],
        "monthly_spend_usd": priv["monthly_spend_usd"],
        "max_response_chars": priv["max_response_chars"],
        "channels": priv["channels"],
        "webhook_path": priv["webhook_path"],
        "last_check_at": priv.get("last_check_at"),
        "last_check_ok": priv.get("last_check_ok") in (True, "true", "1", "True"),
        "last_check_error": priv.get("last_check_error"),
        "website_inbox_id": priv.get("website_inbox_id") or "",
        "website_token_set": bool(priv.get("website_token")),
        "dashboard_url": priv["base_url"],
    }


async def save(db: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
    for key in STR_DEFAULTS:
        if key in payload and payload[key] is not None:
            await _put(db, key, str(payload[key]))
    for key in BOOL_DEFAULTS:
        if key in payload and payload[key] is not None:
            await _put(db, key, "true" if bool(payload[key]) else "false")
    token = str(payload.get("api_access_token") or "").strip()
    if token:
        await _put(db, "api_access_token", encrypt_secret(token))
    bot = str(payload.get("agent_bot_secret") or "").strip()
    if bot:
        await _put(db, "agent_bot_secret", encrypt_secret(bot))
    if "channels" in payload and isinstance(payload["channels"], dict):
        current = (await get_private(db))["channels"]
        for key, item in payload["channels"].items():
            if key not in CHANNEL_KEYS or not isinstance(item, dict):
                continue
            base = current.get(key) if isinstance(current.get(key), dict) else {}
            current[key] = {**base, **item}
        await _put(db, "channels_json", json.dumps(_normalize_channels(current)))
    if "website_inbox_id" in payload and payload["website_inbox_id"] is not None:
        await _put(db, "website_inbox_id", str(payload["website_inbox_id"]))
    if "website_token" in payload and str(payload.get("website_token") or "").strip():
        await _put(db, "website_token", str(payload["website_token"]).strip())
    await db.commit()
    return await get_public(db)


async def record_check(db: AsyncSession, *, ok: bool, error: str | None) -> None:
    await _put(db, "last_check_at", _now())
    await _put(db, "last_check_ok", "true" if ok else "false")
    await _put(db, "last_check_error", (error or "")[:400])
    await db.commit()
