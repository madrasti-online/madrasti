"""Resolve SMTP + dynamic from-mailbox addresses from platform settings."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.email import env_smtp_config
from app.services.platform_settings import get_bool, get_raw, upsert_settings

DEFAULT_MAILBOXES: list[dict[str, str]] = [
    {"id": "noreply", "label": "No-reply", "address": "Madrasti <noreply@madrasti.online>"},
    {"id": "payment", "label": "Payment", "address": "Madrasti Payments <payment@madrasti.online>"},
    {"id": "hello", "label": "Hello", "address": "Madrasti <hello@madrasti.online>"},
    {"id": "news", "label": "News", "address": "Madrasti News <news@madrasti.online>"},
    {"id": "support", "label": "Support", "address": "Madrasti Support <support@madrasti.online>"},
]

_LEGACY_KEYS = {
    "noreply": "email_from_noreply",
    "payment": "email_from_payment",
    "hello": "email_from_hello",
    "news": "email_from_news",
    "support": "email_from_support",
}

_ID_RE = re.compile(r"^[a-z][a-z0-9_]{1,31}$")
_SECRET_KEEP = object()  # sentinel: leave existing password unchanged


def slug_mailbox_id(label: str) -> str:
    raw = re.sub(r"[^a-z0-9]+", "_", (label or "").strip().lower()).strip("_")
    return (raw or "mailbox")[:32]


async def smtp_config_from_db(db: AsyncSession) -> dict[str, Any]:
    """Shared SMTP server + default login (fallback when a mailbox has no own credentials)."""
    base = env_smtp_config()
    host = (await get_raw(db, "smtp_host") or base["host"] or "").strip()
    port_raw = (await get_raw(db, "smtp_port") or str(base["port"])).strip()
    try:
        port = int(port_raw or 587)
    except ValueError:
        port = 587
    user = (await get_raw(db, "smtp_user") or base["user"] or "").strip()
    password = await get_raw(db, "smtp_password")
    if password in (None, ""):
        password = base["password"]
    ssl = await get_bool(db, "smtp_ssl", default=bool(base["ssl"]))
    starttls = await get_bool(db, "smtp_starttls", default=bool(base["starttls"]))
    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password or "",
        "ssl": ssl,
        "starttls": starttls,
        "from_default": base["from_default"],
    }


async def smtp_config_for_mailbox(db: AsyncSession, mailbox: str | None) -> dict[str, Any]:
    """SMTP config for sending: shared host/port + this mailbox's username/password when set."""
    cfg = await smtp_config_from_db(db)
    boxes = await _stored_mailboxes(db)
    mid = (mailbox or "noreply").strip().lower()
    match = next((b for b in boxes if b["id"] == mid), None)
    if not match:
        return cfg
    user = (match.get("username") or "").strip()
    password = match.get("password") or ""
    if user:
        cfg = {**cfg, "user": user}
        if password:
            cfg["password"] = password
    elif password:
        # Rare: password override with shared username
        cfg = {**cfg, "password": password}
    return cfg


async def _legacy_mailboxes(db: AsyncSession) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for m in DEFAULT_MAILBOXES:
        key = _LEGACY_KEYS.get(m["id"])
        configured = (await get_raw(db, key) or "").strip() if key else ""
        out.append(
            {
                "id": m["id"],
                "label": m["label"],
                "address": configured or m["address"],
                "username": "",
                "password": "",
            }
        )
    return out


def _normalize_list(
    raw: list[Any],
    *,
    existing_by_id: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    existing_by_id = existing_by_id or {}
    for item in raw:
        if not isinstance(item, dict):
            continue
        mid = str(item.get("id") or "").strip().lower()
        label = str(item.get("label") or "").strip()
        address = str(item.get("address") or "").strip()
        username = str(item.get("username") or "").strip()
        if not mid and label:
            mid = slug_mailbox_id(label)
        if not _ID_RE.match(mid) or mid in seen or not label or not address:
            continue
        seen.add(mid)
        prev = existing_by_id.get(mid) or {}
        # Blank password on save = keep previous (same pattern as other secret settings)
        incoming_pw = item.get("password", _SECRET_KEEP)
        if incoming_pw is _SECRET_KEEP or incoming_pw is None or str(incoming_pw) == "":
            password = str(prev.get("password") or "")
        else:
            password = str(incoming_pw)
        if not username and prev.get("username"):
            # Allow clearing username only when explicitly sent as ""
            if "username" not in item:
                username = str(prev.get("username") or "")
        out.append(
            {
                "id": mid,
                "label": label[:80],
                "address": address[:255],
                "username": username[:255],
                "password": password[:512],
            }
        )
    return out


def _public_row(b: dict[str, Any]) -> dict[str, Any]:
    """Admin API shape — never return the raw password."""
    pw = (b.get("password") or "").strip()
    return {
        "id": b["id"],
        "label": b["label"],
        "address": b["address"],
        "username": (b.get("username") or "").strip(),
        "has_password": bool(pw),
        "configured": bool((b.get("address") or "").strip()),
    }


def _parse_stored_list(parsed: list[Any]) -> list[dict[str, Any]]:
    """Load mailboxes from JSON including secrets (internal use only)."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in parsed:
        if not isinstance(item, dict):
            continue
        mid = str(item.get("id") or "").strip().lower()
        label = str(item.get("label") or "").strip()
        address = str(item.get("address") or "").strip()
        if not mid and label:
            mid = slug_mailbox_id(label)
        if not _ID_RE.match(mid) or mid in seen or not label or not address:
            continue
        seen.add(mid)
        out.append(
            {
                "id": mid,
                "label": label[:80],
                "address": address[:255],
                "username": str(item.get("username") or "").strip()[:255],
                "password": str(item.get("password") or "")[:512],
            }
        )
    return out


async def _stored_mailboxes(db: AsyncSession) -> list[dict[str, Any]]:
    raw = (await get_raw(db, "email_mailboxes_json") or "").strip()
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                boxes = _parse_stored_list(parsed)
                if boxes:
                    return boxes
        except json.JSONDecodeError:
            pass
    return await _legacy_mailboxes(db)


async def stored_mailboxes(db: AsyncSession) -> list[dict[str, Any]]:
    """Mailboxes including credentials — for the sender runtime only, never for API output."""
    return await _stored_mailboxes(db)


async def list_mailboxes(db: AsyncSession) -> list[dict[str, Any]]:
    return [_public_row(b) for b in await _stored_mailboxes(db)]


async def save_mailboxes(db: AsyncSession, mailboxes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    existing = {b["id"]: b for b in await _stored_mailboxes(db)}
    normalized = _normalize_list(mailboxes, existing_by_id=existing)
    if not normalized:
        raise ValueError("At least one from-email is required")
    if not any(b["id"] == "noreply" for b in normalized):
        # Keep a noreply fallback for system mail
        noreply = next((d for d in DEFAULT_MAILBOXES if d["id"] == "noreply"), None)
        if noreply:
            prev = existing.get("noreply") or {}
            normalized.insert(
                0,
                {
                    "id": noreply["id"],
                    "label": noreply["label"],
                    "address": noreply["address"],
                    "username": str(prev.get("username") or ""),
                    "password": str(prev.get("password") or ""),
                },
            )
    payload = json.dumps(normalized, ensure_ascii=False)
    await upsert_settings(db, {"email_mailboxes_json": payload})
    # Mirror built-in keys so older readers stay in sync
    mirror: dict[str, str | None] = {}
    by_id = {b["id"]: b for b in normalized}
    for mid, key in _LEGACY_KEYS.items():
        if mid in by_id:
            mirror[key] = by_id[mid]["address"]
    if mirror:
        await upsert_settings(db, mirror)
    from app.services.email import refresh_email_runtime

    await refresh_email_runtime(db)
    return await list_mailboxes(db)


async def resolve_from_address(db: AsyncSession, mailbox: str | None) -> str:
    boxes = await list_mailboxes(db)
    mid = (mailbox or "noreply").strip().lower()
    match = next((b for b in boxes if b["id"] == mid), None)
    if match and (match.get("address") or "").strip():
        return str(match["address"]).strip()
    noreply = next((b for b in boxes if b["id"] == "noreply"), None)
    if noreply and (noreply.get("address") or "").strip():
        return str(noreply["address"]).strip()
    cfg = await smtp_config_from_db(db)
    return str(cfg.get("from_default") or "noreply@madrasti.online")


async def mailbox_ids(db: AsyncSession) -> set[str]:
    return {b["id"] for b in await list_mailboxes(db)}
