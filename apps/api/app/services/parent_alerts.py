"""In-app notifications plus Expo push for parent school alerts."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DevicePushToken
from app.models.learning import AppNotification
from app.services.push import send_expo_push


async def notify_parent(
    db: AsyncSession,
    user_id: int | None,
    *,
    title: str,
    body: str | None = None,
    kind: str = "general",
) -> None:
    if not user_id:
        return
    db.add(AppNotification(user_id=user_id, title=title[:200], body=(body or "")[:500], kind=kind, read=False))
    tokens = (
        await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id == user_id))
    ).scalars().all()
    if tokens:
        try:
            send_expo_push(tokens=list(tokens), title=title[:200], body=(body or "")[:180], data={"kind": kind})
        except Exception:
            pass
