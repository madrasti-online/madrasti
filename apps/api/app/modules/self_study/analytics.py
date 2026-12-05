"""Self Study product analytics — funnel events without child PII."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyAnalyticsEvent

ALLOWED_EVENTS = (
    "assessment_started",
    "questionnaire_completed",
    "assessment_completed",
    "result_viewed",
    "claim_started",
    "claim_completed",
    "plan_viewed",
    "checkout_blocked",  # paid checkout flag off
    "subscription_activated",
    "session_completed",
    "review_triggered",
    "coach_fallback",
    "coverage_gap_reported",
    "notification_dispatched",
    "flag_gated_access",
)

# Props keys that must never be stored
_BLOCKED_PROP_KEYS = {
    "name",
    "display_name",
    "full_name",
    "email",
    "phone",
    "date_of_birth",
    "dob",
    "child_name",
    "password",
    "claim_token",
    "session_token",
}


def _hash_token(token: str | None) -> str | None:
    if not token:
        return None
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _sanitize_props(props: dict[str, Any] | None) -> dict[str, Any]:
    if not props:
        return {}
    out: dict[str, Any] = {}
    for k, v in props.items():
        key = str(k).lower()
        if key in _BLOCKED_PROP_KEYS or "token" in key or "password" in key:
            continue
        if isinstance(v, (str, int, float, bool)) or v is None:
            out[str(k)] = v
        elif isinstance(v, list) and all(isinstance(x, (str, int, float, bool)) for x in v[:20]):
            out[str(k)] = v[:20]
    return out


async def track_event(
    db: AsyncSession,
    *,
    event_name: str,
    actor_user_id: int | None = None,
    learner_id: int | None = None,
    session_token: str | None = None,
    props: dict[str, Any] | None = None,
) -> SelfStudyAnalyticsEvent | None:
    if event_name not in ALLOWED_EVENTS:
        return None
    row = SelfStudyAnalyticsEvent(
        event_name=event_name,
        actor_user_id=actor_user_id,
        learner_id=learner_id,
        session_token_hash=_hash_token(session_token),
        props_json=json.dumps(_sanitize_props(props), ensure_ascii=False) or None,
    )
    db.add(row)
    await db.flush()
    return row


async def summary(db: AsyncSession, *, days: int = 30) -> dict[str, Any]:
    since = datetime.now(timezone.utc) - timedelta(days=max(1, min(days, 365)))
    rows = (
        await db.execute(
            select(SelfStudyAnalyticsEvent).where(SelfStudyAnalyticsEvent.created_at >= since)
        )
    ).scalars().all()
    counts = Counter(r.event_name for r in rows)
    return {
        "days": days,
        "total_events": len(rows),
        "by_event": dict(sorted(counts.items())),
        "allowed_events": list(ALLOWED_EVENTS),
        "privacy_note": "Events exclude child PII, emails, names, and raw session/claim tokens.",
    }
