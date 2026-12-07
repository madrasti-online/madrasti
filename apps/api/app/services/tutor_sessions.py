"""Materialise tutor offering weekly patterns into LiveClassSession rows."""

from __future__ import annotations

from datetime import datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LiveClassSession, TutorOffering

_DAY_MAP = {
    "mon": 0,
    "monday": 0,
    "tue": 1,
    "tues": 1,
    "tuesday": 1,
    "wed": 2,
    "wednesday": 2,
    "thu": 3,
    "thur": 3,
    "thurs": 3,
    "thursday": 3,
    "fri": 4,
    "friday": 4,
    "sat": 5,
    "saturday": 5,
    "sun": 6,
    "sunday": 6,
}


def parse_days_of_week(raw: str | None) -> list[int]:
    if not raw:
        return []
    out: list[int] = []
    for part in raw.replace(";", ",").split(","):
        key = part.strip().lower()
        if not key:
            continue
        if key in _DAY_MAP:
            day = _DAY_MAP[key]
            if day not in out:
                out.append(day)
            continue
        # Accept 0-6 or 1-7
        if key.isdigit():
            n = int(key)
            if 0 <= n <= 6 and n not in out:
                out.append(n)
            elif 1 <= n <= 7 and (n % 7) not in out:
                out.append(n % 7)
    return out


def parse_hhmm(raw: str | None, default: time = time(9, 0)) -> time:
    if not raw:
        return default
    try:
        hh, mm = raw.strip().split(":")[:2]
        return time(int(hh), int(mm))
    except Exception:
        return default


def _slug_room(raw: str) -> str:
    room = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in raw.strip())[:64]
    return room.strip("-_") or "tutor-class"


async def materialise_offering_sessions(
    db: AsyncSession,
    offering: TutorOffering,
    *,
    weeks: int = 4,
    host_user_id: int | None = None,
    host_name: str | None = None,
) -> list[LiveClassSession]:
    """Create scheduled sessions for the next `weeks` matching days_of_week.

    Each date has one occurrence; cancelled and completed dates stay reserved.
    """
    days = parse_days_of_week(offering.days_of_week)
    if not days:
        return []

    start_t = parse_hhmm(offering.start_time)
    today = datetime.now(timezone.utc).date()
    horizon = today + timedelta(weeks=max(1, weeks))
    existing = (
        await db.execute(
            select(LiveClassSession.scheduled_start).where(
                LiveClassSession.offering_id == offering.id,
                LiveClassSession.scheduled_start >= datetime.combine(today, time.min, tzinfo=timezone.utc),
                LiveClassSession.scheduled_start < datetime.combine(horizon + timedelta(days=1), time.min, tzinfo=timezone.utc),
            )
        )
    ).scalars().all()
    existing_dates = {
        (start.astimezone(timezone.utc) if start.tzinfo else start).date()
        for start in existing
    }

    created: list[LiveClassSession] = []
    cursor = today
    while cursor <= horizon:
        if cursor.weekday() in days and cursor not in existing_dates:
            scheduled = datetime.combine(cursor, start_t, tzinfo=timezone.utc)
            room = _slug_room(f"tutor-{offering.tutor_profile_id}-c{offering.id}-{cursor.isoformat()}")
            session = LiveClassSession(
                organisation_id=None,
                tutor_profile_id=offering.tutor_profile_id,
                offering_id=offering.id,
                title=offering.title,
                room_name=room,
                host_user_id=host_user_id,
                host_name=host_name,
                delivery_mode="online" if (offering.mode or "online") != "in_person" else "in_school",
                status="scheduled",
                scheduled_start=scheduled,
            )
            db.add(session)
            created.append(session)
            existing_dates.add(cursor)
        cursor += timedelta(days=1)

    if created:
        await db.flush()
    return created
