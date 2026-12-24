"""Child PIN checks and remote kids-mode approval."""

from __future__ import annotations

import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password, verify_password
from app.models import FamilyChild, KidsModeRequest, User
from app.services.family import is_child_login
from app.services.parent_alerts import notify_parent

_attempts: dict[str, list[float]] = {}
REQUEST_MINUTES = 30


def _rate_limited(key: str) -> bool:
    now = time.monotonic()
    recent = [stamp for stamp in _attempts.get(key, []) if now - stamp < 900]
    _attempts[key] = recent
    return len(recent) >= 8


def _note_failure(key: str) -> None:
    _attempts.setdefault(key, []).append(time.monotonic())


def _clear_failures(key: str) -> None:
    _attempts[key] = []


def hash_poll_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def require_pin(pin: str) -> str:
    value = (pin or "").strip()
    if not value.isdigit() or len(value) != 4:
        raise HTTPException(status_code=400, detail="PIN must be 4 digits")
    return value


async def set_child_pin(db: AsyncSession, parent: User, child: FamilyChild, pin: str) -> None:
    if is_child_login(parent):
        raise HTTPException(status_code=403, detail="A child login cannot set a PIN")
    value = require_pin(pin)
    siblings = (
        await db.execute(
            select(FamilyChild).where(
                FamilyChild.parent_user_id == parent.id,
                FamilyChild.id != child.id,
                FamilyChild.pin_hash.is_not(None),
            )
        )
    ).scalars().all()
    for sibling in siblings:
        if sibling.pin_hash and verify_password(value, sibling.pin_hash):
            raise HTTPException(status_code=409, detail="Each child needs a different PIN")
    child.pin_hash = hash_password(value)
    await db.commit()


async def verify_child_pin(db: AsyncSession, parent: User, child: FamilyChild, pin: str) -> None:
    key = f"child:{parent.id}:{child.id}"
    if _rate_limited(key):
        raise HTTPException(status_code=429, detail="Too many PIN attempts. Try again later.")
    value = require_pin(pin)
    if not child.pin_hash or not verify_password(value, child.pin_hash):
        _note_failure(key)
        raise HTTPException(status_code=403, detail="Incorrect PIN")
    _clear_failures(key)


async def match_child_pin(db: AsyncSession, parent: User, pin: str) -> FamilyChild:
    key = f"parent:{parent.id}"
    if _rate_limited(key):
        raise HTTPException(status_code=429, detail="Too many PIN attempts. Try again later.")
    value = require_pin(pin)
    rows = (
        await db.execute(select(FamilyChild).where(FamilyChild.parent_user_id == parent.id))
    ).scalars().all()
    matches = [row for row in rows if row.pin_hash and verify_password(value, row.pin_hash)]
    if len(matches) != 1:
        _note_failure(key)
        raise HTTPException(status_code=401, detail="Incorrect PIN")
    _clear_failures(key)
    return matches[0]


async def start_kids_request(
    db: AsyncSession,
    *,
    parent: User,
    child: FamilyChild,
    device_label: str,
) -> tuple[KidsModeRequest, str]:
    if not child.user_id:
        raise HTTPException(status_code=409, detail="Create a login for this child before using another phone")
    login = await db.get(User, child.user_id)
    if login is None or not login.is_active:
        raise HTTPException(status_code=403, detail="This child login is turned off")
    poll_token = secrets.token_urlsafe(24)
    row = KidsModeRequest(
        parent_user_id=parent.id,
        family_child_id=child.id,
        poll_token_hash=hash_poll_token(poll_token),
        device_label=(device_label or "Phone")[:120],
        status="pending",
    )
    db.add(row)
    await db.flush()
    await notify_parent(
        db,
        parent.id,
        title=f"{child.full_name} wants to study",
        body=f"kids:{row.id}|{child.full_name} asked to open kids mode on {row.device_label}.",
        kind="kids_mode",
    )
    await db.commit()
    await db.refresh(row)
    return row, poll_token


def _fresh(row: KidsModeRequest) -> bool:
    created = row.created_at
    if created is None:
        return True
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc) - created <= timedelta(minutes=REQUEST_MINUTES)


async def load_poll_request(db: AsyncSession, request_id: int, poll_token: str) -> KidsModeRequest:
    row = await db.get(KidsModeRequest, request_id)
    if row is None or not poll_token or hash_poll_token(poll_token) != row.poll_token_hash:
        raise HTTPException(status_code=404, detail="Request not found")
    if row.status == "pending" and not _fresh(row):
        row.status = "expired"
        await db.commit()
    return row
