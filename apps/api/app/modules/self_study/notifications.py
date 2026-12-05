"""Self Study notification helpers — reuses email + Expo push services.

Respects per-user preferences and quiet hours / timezone when available.
Live delivery uses existing SMTP/Expo; dry_run never contacts external providers.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.push_token import DevicePushToken
from app.models.self_study import SelfStudyNotificationPreference
from app.models.user import User
from app.services.email import send_email
from app.services.push import send_expo_push

NOTIFICATION_KINDS = (
    "upcoming_session",
    "missed_session",
    "weekly_parent_report",
    "monthly_assessment",
    "quran_revision",
    "subscription_expiry",
    "successful_renewal",
    "failed_payment",
)

TEMPLATES: dict[str, dict[str, str]] = {
    "upcoming_session": {
        "subject": "Upcoming Self Study session",
        "body": "You have a Self Study session coming up soon. Open Madrasti to continue learning.",
        "push_title": "Session coming up",
        "push_body": "Your Self Study session is scheduled soon.",
    },
    "missed_session": {
        "subject": "Missed Self Study session",
        "body": "A scheduled Self Study session was missed. You can reschedule from the study home.",
        "push_title": "Missed session",
        "push_body": "Tap to reschedule your Self Study session.",
    },
    "weekly_parent_report": {
        "subject": "Weekly Self Study report",
        "body": "Your child's weekly Self Study summary is ready in the parent portal.",
        "push_title": "Weekly report",
        "push_body": "View this week's Self Study progress.",
    },
    "monthly_assessment": {
        "subject": "Monthly assessment reminder",
        "body": "It is time for the monthly Self Study assessment check-in.",
        "push_title": "Monthly assessment",
        "push_body": "Complete the monthly Self Study check-in.",
    },
    "quran_revision": {
        "subject": "Quran revision reminder",
        "body": "A Quran revision session is due. Open the Quran player to practise.",
        "push_title": "Quran revision",
        "push_body": "Time to revise your memorisation.",
    },
    "subscription_expiry": {
        "subject": "Self Study subscription ending soon",
        "body": "Your Self Study subscription renews or ends soon. Review billing in the parent portal.",
        "push_title": "Subscription ending soon",
        "push_body": "Review your Self Study subscription.",
    },
    "successful_renewal": {
        "subject": "Self Study renewed",
        "body": "Your Self Study subscription renewed successfully.",
        "push_title": "Subscription renewed",
        "push_body": "Self Study access continues.",
    },
    "failed_payment": {
        "subject": "Self Study payment failed",
        "body": "A Self Study payment failed. Update payment details to restore access.",
        "push_title": "Payment failed",
        "push_body": "Update billing to keep Self Study access.",
    },
}


def default_kinds() -> dict[str, bool]:
    return {k: True for k in NOTIFICATION_KINDS}


def _parse_kinds(raw: str | None) -> dict[str, bool]:
    base = default_kinds()
    if not raw:
        return base
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return base
    if not isinstance(data, dict):
        return base
    for k in NOTIFICATION_KINDS:
        if k in data:
            base[k] = bool(data[k])
    return base


def _resolve_tz(name: str | None):
    """Best-effort ZoneInfo; Windows may lack tzdata — fall back to UTC."""
    key = (name or "UTC").strip() or "UTC"
    try:
        return ZoneInfo(key)
    except Exception:  # noqa: BLE001
        try:
            return ZoneInfo("UTC")
        except Exception:  # noqa: BLE001
            return timezone.utc


def _valid_timezone_name(name: str) -> bool:
    """Accept IANA-looking names even when tzdata is not installed."""
    key = (name or "").strip()
    if not key or len(key) > 64:
        return False
    if key.upper() == "UTC":
        return True
    # Area/Location or Area/Location/Sub — avoid free-text injection
    parts = key.split("/")
    if len(parts) < 2 or len(parts) > 3:
        return False
    return all(p and p.replace("_", "").replace("-", "").isalnum() for p in parts)


def _in_quiet_hours(pref: SelfStudyNotificationPreference, now_utc: datetime | None = None) -> bool:
    start = (pref.quiet_hours_start or "").strip()
    end = (pref.quiet_hours_end or "").strip()
    if not start or not end:
        return False
    tz = _resolve_tz(pref.timezone)
    now = (now_utc or datetime.now(timezone.utc)).astimezone(tz)
    cur = now.strftime("%H:%M")
    if start <= end:
        return start <= cur < end
    # wraps midnight
    return cur >= start or cur < end


async def get_or_create_prefs(db: AsyncSession, user_id: int) -> SelfStudyNotificationPreference:
    row = (
        await db.execute(
            select(SelfStudyNotificationPreference).where(SelfStudyNotificationPreference.user_id == user_id)
        )
    ).scalar_one_or_none()
    if row:
        return row
    row = SelfStudyNotificationPreference(
        user_id=user_id,
        timezone="UTC",
        email_enabled=True,
        push_enabled=True,
        kinds_json=json.dumps(default_kinds()),
    )
    db.add(row)
    await db.flush()
    return row


def prefs_out(row: SelfStudyNotificationPreference) -> dict[str, Any]:
    return {
        "user_id": row.user_id,
        "timezone": row.timezone,
        "email_enabled": row.email_enabled,
        "push_enabled": row.push_enabled,
        "kinds": _parse_kinds(row.kinds_json),
        "quiet_hours_start": row.quiet_hours_start,
        "quiet_hours_end": row.quiet_hours_end,
        "supported_kinds": list(NOTIFICATION_KINDS),
    }


async def update_prefs(
    db: AsyncSession,
    user_id: int,
    *,
    timezone_name: str | None = None,
    email_enabled: bool | None = None,
    push_enabled: bool | None = None,
    kinds: dict[str, bool] | None = None,
    quiet_hours_start: str | None = None,
    quiet_hours_end: str | None = None,
) -> SelfStudyNotificationPreference:
    row = await get_or_create_prefs(db, user_id)
    if timezone_name is not None:
        if not _valid_timezone_name(timezone_name):
            raise ValueError(f"Invalid timezone: {timezone_name}")
        row.timezone = timezone_name.strip()
    if email_enabled is not None:
        row.email_enabled = email_enabled
    if push_enabled is not None:
        row.push_enabled = push_enabled
    if kinds is not None:
        merged = _parse_kinds(row.kinds_json)
        for k, v in kinds.items():
            if k in NOTIFICATION_KINDS:
                merged[k] = bool(v)
        row.kinds_json = json.dumps(merged)
    if quiet_hours_start is not None:
        row.quiet_hours_start = quiet_hours_start or None
    if quiet_hours_end is not None:
        row.quiet_hours_end = quiet_hours_end or None
    await db.flush()
    return row


async def push_tokens_for_user(db: AsyncSession, user_id: int) -> list[str]:
    rows = (
        await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id == user_id))
    ).scalars().all()
    return [t for t in rows if t]


def notify_email(*, to: str, subject: str, body: str) -> dict[str, Any]:
    return send_email(to=to, subject=subject, body=body)


def notify_push_tokens(
    *, tokens: list[str], title: str, body: str, data: dict[str, Any] | None = None
) -> dict[str, Any]:
    if not tokens:
        return {"channel": "push", "status": "skipped_no_tokens"}
    return send_expo_push(tokens=tokens, title=title, body=body, data=data)


async def dispatch_notification(
    db: AsyncSession,
    *,
    user: User,
    kind: str,
    dry_run: bool = True,
    extra_body: str | None = None,
) -> dict[str, Any]:
    if kind not in NOTIFICATION_KINDS:
        return {"ok": False, "error": "unknown_kind", "kind": kind}

    pref = await get_or_create_prefs(db, user.id)
    kinds = _parse_kinds(pref.kinds_json)
    if not kinds.get(kind, True):
        return {"ok": True, "status": "skipped_kind_disabled", "kind": kind, "dry_run": dry_run}

    if _in_quiet_hours(pref):
        return {"ok": True, "status": "skipped_quiet_hours", "kind": kind, "timezone": pref.timezone}

    tmpl = TEMPLATES[kind]
    subject = tmpl["subject"]
    body = tmpl["body"] + (f"\n\n{extra_body}" if extra_body else "")
    result: dict[str, Any] = {
        "ok": True,
        "kind": kind,
        "dry_run": dry_run,
        "timezone": pref.timezone,
        "channels": {},
    }

    if pref.email_enabled and user.email:
        if dry_run:
            result["channels"]["email"] = {"status": "dry_run", "to": user.email, "subject": subject}
        else:
            result["channels"]["email"] = notify_email(to=user.email, subject=subject, body=body)
    else:
        result["channels"]["email"] = {"status": "skipped"}

    if pref.push_enabled:
        tokens = await push_tokens_for_user(db, user.id)
        if dry_run:
            result["channels"]["push"] = {
                "status": "dry_run",
                "token_count": len(tokens),
                "title": tmpl["push_title"],
            }
        else:
            result["channels"]["push"] = notify_push_tokens(
                tokens=tokens,
                title=tmpl["push_title"],
                body=tmpl["push_body"],
                data={"kind": kind, "module": "self_study"},
            )
    else:
        result["channels"]["push"] = {"status": "skipped"}

    return result
