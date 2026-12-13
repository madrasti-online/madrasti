"""Short-lived verification links. Social handles are never proof of identity."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import User
from app.models.engagement import EngagementSession

PURPOSE = "engagement_verify"


def make_verify_token(*, user_id: int, session_id: int, minutes: int = 20) -> str:
    payload = {
        "sub": str(user_id),
        "type": PURPOSE,
        "sid": session_id,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def verify_url(*, user_id: int, session_id: int) -> str:
    token = make_verify_token(user_id=user_id, session_id=session_id)
    base = settings.hub_public_url.rstrip("/")
    return f"{base}/auth?engagement={quote(token, safe='')}"


def read_verify_token(token: str) -> tuple[int, int]:
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except JWTError as exc:
        raise ValueError("This verification link is invalid or has expired") from exc
    if data.get("type") != PURPOSE or not data.get("sub") or data.get("sid") is None:
        raise ValueError("This verification link is invalid or has expired")
    return int(data["sub"]), int(data["sid"])


async def attach_session(db: AsyncSession, session: EngagementSession, user: User) -> None:
    session.identity_user_id = user.id
    session.identity_verified_at = datetime.now(timezone.utc)
