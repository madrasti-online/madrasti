"""Signed password-reset / set-password links.

The token carries a fingerprint of the current password hash, so it stops working as soon
as the password changes (one-time use) and after it expires.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from jose import JWTError, jwt

from app.core.config import settings
from app.models import User

RESET_MINUTES = 60
SETUP_MINUTES = 60 * 24 * 7


def _fingerprint(user: User) -> str:
    return hashlib.sha256((user.password_hash or "").encode("utf-8")).hexdigest()[:20]


def make_reset_token(user: User, minutes: int = RESET_MINUTES) -> str:
    payload = {
        "sub": str(user.id),
        "type": "reset",
        "fp": _fingerprint(user),
        "exp": datetime.now(timezone.utc) + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def reset_url(user: User, minutes: int = RESET_MINUTES) -> str:
    token = make_reset_token(user, minutes)
    return f"{settings.hub_public_url.rstrip('/')}/reset-password?token={quote(token, safe='')}"


def read_reset_token(token: str) -> tuple[int, str]:
    """Return (user_id, fingerprint) or raise ValueError."""
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError as exc:
        raise ValueError("This link is invalid or has expired") from exc
    if data.get("type") != "reset" or not data.get("sub") or not data.get("fp"):
        raise ValueError("This link is invalid or has expired")
    return int(data["sub"]), str(data["fp"])


def token_matches(user: User, fingerprint: str) -> bool:
    return _fingerprint(user) == fingerprint
