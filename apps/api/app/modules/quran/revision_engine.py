"""Ayah-level SRS revision engine for personal programmes."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import (
    QuranAyahMastery,
    QuranChapter,
    QuranPersonalSession,
    QuranProgramme,
    QuranProgrammePrior,
    QuranRecording,
    QuranRevisionEvent,
    QuranWord,
)
from app.modules.quran import memorisation_defaults as mem_defaults
from app.modules.quran import settings_service as qsettings
from app.modules.quran.juz_ranges import ranges_for_goal

RESULT_STATUSES = ("mastered", "needs_revision", "needs_relearning")


def _parse_verse_key(verse_key: str) -> tuple[int, int]:
    parts = str(verse_key).split(":")
    return int(parts[0]), int(parts[1])



def _as_utc(value: datetime | None) -> datetime | None:
    """MySQL DATETIME is naive. Treat it as UTC so it can compare with aware clocks."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _next_interval(intervals: list[int], current: int, result: str) -> int:
    ordered = sorted(int(x) for x in intervals if int(x) > 0) or [1, 3, 7, 14, 30]
    if result == "needs_relearning":
        return ordered[0]
    if result == "needs_revision":
        # drop one step
        lower = [x for x in ordered if x < current]
        return lower[-1] if lower else ordered[0]
    # mastered — advance one step (first success from 0 → first interval)
    if current <= 0:
        return ordered[0]
    higher = [x for x in ordered if x > current]
    return higher[0] if higher else ordered[-1]


def _status_for_result(result: str, interval_after: int, intervals: list[int]) -> str:
    if result == "needs_relearning":
        return "needs_relearning"
    if result == "needs_revision":
        return "needs_revision"
    ordered = sorted(intervals) or [1, 3, 7, 14, 30]
    if interval_after >= ordered[-1]:
        return "mastered"
    if interval_after >= (ordered[2] if len(ordered) > 2 else 7):
        return "older"
    return "recent"


async def _chapter_verse_counts(db: AsyncSession) -> dict[int, int]:
    cfg = await qsettings.get_config(db)
    rows = (
        await db.execute(
            select(QuranChapter.chapter_number, QuranChapter.verses_count).where(
                QuranChapter.environment == cfg["environment"]
            )
        )
    ).all()
    return {int(n): int(c) for n, c in rows}


async def expand_goal_verse_keys(
    db: AsyncSession,
    programme: QuranProgramme,
) -> list[str]:
    counts = await _chapter_verse_counts(db)
    ranges = ranges_for_goal(
        goal_kind=programme.goal_kind,
        goal_chapter=programme.goal_chapter,
        goal_juz=programme.goal_juz,
    )
    keys: list[str] = []
    for ch, a_from, a_to in ranges:
        vmax = counts.get(ch) or 0
        if vmax <= 0:
            continue
        lo = max(1, a_from)
        hi = min(vmax, a_to if a_to < 999 else vmax)
        for n in range(lo, hi + 1):
            keys.append(f"{ch}:{n}")
    return keys


async def seed_priors_as_mastered(
    db: AsyncSession,
    *,
    user_id: int,
    priors: list[QuranProgrammePrior],
) -> int:
    defaults = await mem_defaults.get_defaults(db)
    intervals = defaults["intervals_days"]
    now = datetime.now(timezone.utc)
    seeded = 0
    for p in priors:
        for n in range(p.ayah_from, p.ayah_to + 1):
            vk = f"{p.chapter_number}:{n}"
            row = (
                await db.execute(
                    select(QuranAyahMastery).where(
                        QuranAyahMastery.user_id == user_id,
                        QuranAyahMastery.verse_key == vk,
                    )
                )
            ).scalar_one_or_none()
            if not row:
                row = QuranAyahMastery(
                    user_id=user_id,
                    verse_key=vk,
                    chapter_number=p.chapter_number,
                    verse_number=n,
                )
                db.add(row)
            row.status = "mastered"
            row.interval_days = intervals[-1] if intervals else 30
            row.streak = max(row.streak, 1)
            row.due_at = now + timedelta(days=row.interval_days)
            row.last_result = "mastered"
            row.source = "personal"
            row.last_assessed_at = now
            seeded += 1
    return seeded


async def ensure_learning_cards(
    db: AsyncSession,
    *,
    user_id: int,
    verse_keys: list[str],
) -> None:
    existing = set(
        (
            await db.execute(
                select(QuranAyahMastery.verse_key).where(
                    QuranAyahMastery.user_id == user_id,
                    QuranAyahMastery.verse_key.in_(verse_keys or ["__none__"]),
                )
            )
        ).scalars().all()
    )
    for vk in verse_keys:
        if vk in existing:
            continue
        ch, n = _parse_verse_key(vk)
        db.add(
            QuranAyahMastery(
                user_id=user_id,
                verse_key=vk,
                chapter_number=ch,
                verse_number=n,
                status="new",
                interval_days=0,
                streak=0,
                source="personal",
            )
        )


async def apply_assessment_result(
    db: AsyncSession,
    *,
    user_id: int,
    verse_keys: list[str],
    result: str,
    kind: str = "self",
    session_id: int | None = None,
    assessment_id: int | None = None,
    source: str = "personal",
) -> dict[str, Any]:
    if result not in RESULT_STATUSES:
        raise ValueError(f"result must be one of {RESULT_STATUSES}")
    defaults = await mem_defaults.get_defaults(db)
    intervals = defaults["intervals_days"]
    now = datetime.now(timezone.utc)
    updated = 0
    for vk in verse_keys:
        ch, n = _parse_verse_key(vk)
        row = (
            await db.execute(
                select(QuranAyahMastery).where(
                    QuranAyahMastery.user_id == user_id,
                    QuranAyahMastery.verse_key == vk,
                )
            )
        ).scalar_one_or_none()
        if not row:
            row = QuranAyahMastery(
                user_id=user_id,
                verse_key=vk,
                chapter_number=ch,
                verse_number=n,
                source=source,
            )
            db.add(row)
        before_interval = int(row.interval_days or 0)
        before_due = row.due_at
        after_interval = _next_interval(intervals, before_interval, result)
        if result == "needs_relearning" and before_interval <= 0:
            # same-day catch-up hint: 12h then first interval on next success
            due_after = now + timedelta(hours=12)
        else:
            due_after = now + timedelta(days=after_interval)
        row.interval_days = after_interval
        row.due_at = due_after
        row.last_result = result
        row.source = source
        row.last_session_id = session_id
        row.last_assessed_at = now
        row.status = _status_for_result(result, after_interval, intervals)
        if result == "mastered":
            row.streak = int(row.streak or 0) + 1
        else:
            row.streak = 0
        db.add(
            QuranRevisionEvent(
                user_id=user_id,
                verse_key=vk,
                result=result,
                interval_before=before_interval,
                interval_after=after_interval,
                due_before=before_due,
                due_after=due_after,
                session_id=session_id,
                assessment_id=assessment_id,
                kind=kind,
            )
        )
        updated += 1
    return {"updated": updated, "result": result}


async def word_weights(db: AsyncSession, verse_keys: list[str]) -> dict[str, int]:
    if not verse_keys:
        return {}
    cfg = await qsettings.get_config(db)
    rows = (
        await db.execute(
            select(QuranWord.verse_key, func.count())
            .where(
                QuranWord.environment == cfg["environment"],
                QuranWord.verse_key.in_(verse_keys),
            )
            .group_by(QuranWord.verse_key)
        )
    ).all()
    out = {vk: 8 for vk in verse_keys}  # default weight
    for vk, cnt in rows:
        out[str(vk)] = max(3, int(cnt))
    return out


def is_learning_day(programme: QuranProgramme, on: date) -> bool:
    try:
        days = json.loads(programme.days_json or "[]")
    except json.JSONDecodeError:
        days = list(range(7))
    if not isinstance(days, list) or not days:
        days = list(range(7))
    # Python weekday: Mon=0
    return int(on.weekday()) in {int(d) for d in days}


async def build_today_payload(
    db: AsyncSession,
    *,
    user_id: int,
    programme: QuranProgramme,
    on: date | None = None,
    exclude_keys: set[str] | None = None,
) -> dict[str, Any]:
    defaults = await mem_defaults.get_defaults(db)
    day = on or datetime.now(timezone.utc).date()
    now = datetime.now(timezone.utc)
    goal_keys = await expand_goal_verse_keys(db, programme)
    await ensure_learning_cards(db, user_id=user_id, verse_keys=goal_keys)
    await db.flush()

    cards = (
        await db.execute(select(QuranAyahMastery).where(QuranAyahMastery.user_id == user_id))
    ).scalars().all()
    goal_set = set(goal_keys)
    cards = [c for c in cards if c.verse_key in goal_set]
    if exclude_keys:
        # "Next lesson": skip ayahs already covered earlier today.
        cards = [c for c in cards if c.verse_key not in exclude_keys]

    overdue: list[QuranAyahMastery] = []
    relearn: list[QuranAyahMastery] = []
    recent_due: list[QuranAyahMastery] = []
    older_due: list[QuranAyahMastery] = []
    fresh: list[QuranAyahMastery] = []
    for c in cards:
        if c.status in ("needs_relearning",):
            relearn.append(c)
        elif c.status == "new" or (c.interval_days == 0 and not c.last_result):
            fresh.append(c)
        else:
            due = _as_utc(c.due_at)
            if due and due <= now:
                if c.status in ("needs_revision", "recent"):
                    recent_due.append(c)
                elif c.status in ("older", "mastered"):
                    older_due.append(c)
                else:
                    overdue.append(c)

    # Sort helpers
    def due_key(c: QuranAyahMastery):
        return _as_utc(c.due_at) or now

    overdue.sort(key=due_key)
    relearn.sort(key=due_key)
    recent_due.sort(key=due_key)
    older_due.sort(key=due_key)
    fresh.sort(key=lambda c: (c.chapter_number, c.verse_number))

    # Weak-day: shrink new if many due
    due_count = len(overdue) + len(relearn) + len(recent_due) + len(older_due)
    new_limit = int(programme.new_limit or defaults["new_limit"])
    if due_count >= new_limit * 2:
        new_limit = max(1, new_limit // 2)
    if any(c.status == "needs_relearning" for c in relearn):
        new_limit = max(0, new_limit // 2)

    # Budget = average lesson length: minutes × ~12 words/min, measured in real word counts.
    # Ayahs are never split: we add whole ayahs until the average is reached.
    budget = max(20, int(programme.session_minutes or defaults["session_minutes"]) * 12)
    candidate_keys = list({c.verse_key for c in overdue + relearn + recent_due + older_due + fresh})
    weights = await word_weights(db, candidate_keys)
    selected: list[tuple[str, str]] = []  # (bucket, verse_key)
    used = 0

    def take(bucket: str, items: list[QuranAyahMastery], limit: int | None = None):
        nonlocal used
        n = 0
        for c in items:
            if limit is not None and n >= limit:
                break
            if used >= budget:
                break
            if any(vk == c.verse_key for _, vk in selected):
                continue
            selected.append((bucket, c.verse_key))
            used += weights.get(c.verse_key, 8)
            n += 1

    take("overdue", overdue + relearn)
    take("recent", recent_due)
    take("older", older_due)
    # New ayahs fill whatever time is left (in order, whole ayahs) — the surah is
    # divided into consecutive chunks sized by the lesson minutes, not a fixed ayah count.
    take("new", fresh, limit=new_limit)

    keys = [vk for _, vk in selected]
    weights = {k: weights.get(k, 8) for k in keys}
    # refine used with real weights (informational)
    payload = {
        "scheduled_on": day.isoformat(),
        "new": [vk for b, vk in selected if b == "new"],
        "recent": [vk for b, vk in selected if b in ("recent", "overdue")],
        "older": [vk for b, vk in selected if b == "older"],
        "overdue": [vk for b, vk in selected if b == "overdue"],
        "all": keys,
        "weights": weights,
        "new_limit_applied": new_limit,
        "budget_words": budget,
    }
    return payload


async def get_or_create_today_session(
    db: AsyncSession,
    *,
    user_id: int,
    programme: QuranProgramme,
) -> QuranPersonalSession:
    day = datetime.now(timezone.utc).date()
    row = (
        await db.execute(
            select(QuranPersonalSession).where(
                QuranPersonalSession.programme_id == programme.id,
                QuranPersonalSession.scheduled_on == day,
            )
        )
    ).scalar_one_or_none()
    if row:
        # One row per day (unique constraint). If already finished, reopen for
        # extra practice so step buttons work again; keep prior self_assessment.
        if row.status in ("completed", "done"):
            row.status = "in_progress"
            row.current_step = "revision"
            row.hide_text = False
            row.submitted_at = None
        return row
    if programme.status != "active":
        raise RuntimeError("Programme is paused")
    if not is_learning_day(programme, day):
        # Still allow an empty catch-up revision-only session if overdue exists
        payload = await build_today_payload(db, user_id=user_id, programme=programme, on=day)
        if not payload["all"]:
            raise RuntimeError("Not a learning day and nothing overdue")
    else:
        payload = await build_today_payload(db, user_id=user_id, programme=programme, on=day)
    row = QuranPersonalSession(
        user_id=user_id,
        programme_id=programme.id,
        scheduled_on=day,
        status="pending",
        current_step="revision",
        payload_json=json.dumps(payload, ensure_ascii=False),
    )
    db.add(row)
    await db.flush()
    return row


async def lesson_progress(
    db: AsyncSession,
    *,
    user_id: int,
    programme: QuranProgramme,
) -> tuple[int, int]:
    """Return (current_lesson, total_lessons) for the programme goal, sized by session minutes.

    A lesson is "introduced" once its ayahs are assessed. Current lesson = chunks already
    fully introduced + 1 (capped at total).
    """
    goal_keys = await expand_goal_verse_keys(db, programme)
    if not goal_keys:
        return (0, 0)
    defaults = await mem_defaults.get_defaults(db)
    per_lesson = max(1, int(programme.new_limit or defaults["new_limit"]))

    # Chunk boundaries (exclusive end index): one lesson = the plan's new ayahs per day.
    ends: list[int] = list(range(per_lesson, len(goal_keys), per_lesson))
    ends.append(len(goal_keys))

    goal_set = set(goal_keys)
    cards_rows = (
        await db.execute(select(QuranAyahMastery).where(QuranAyahMastery.user_id == user_id))
    ).scalars().all()
    cards = {c.verse_key: c for c in cards_rows if c.verse_key in goal_set}

    def introduced(c: QuranAyahMastery) -> bool:
        return not (c.status == "new" or (c.interval_days == 0 and not c.last_result))

    p = 0
    while p < len(goal_keys):
        c = cards.get(goal_keys[p])
        if c is None or not introduced(c):
            break
        p += 1
    done = sum(1 for e in ends if e <= p)
    total = len(ends)
    return (min(done + 1, total), total)


async def advance_to_next_lesson(
    db: AsyncSession,
    *,
    user_id: int,
    programme: QuranProgramme,
) -> QuranPersonalSession:
    """Build the next chunk of the surah for today (after the current lesson is done)."""
    session = await get_or_create_today_session(db, user_id=user_id, programme=programme)
    try:
        prev = json.loads(session.payload_json or "{}")
    except json.JSONDecodeError:
        prev = {}
    covered = set(prev.get("covered_today") or []) | set(prev.get("all") or [])
    day = datetime.now(timezone.utc).date()
    payload = await build_today_payload(
        db, user_id=user_id, programme=programme, on=day, exclude_keys=covered
    )
    if not payload["all"]:
        raise RuntimeError("You have finished everything planned for now. Come back tomorrow.")
    max_rec = (
        await db.execute(
            select(func.max(QuranRecording.id)).where(QuranRecording.personal_session_id == session.id)
        )
    ).scalar_one_or_none()
    payload["covered_today"] = sorted(covered)
    payload["lesson_number"] = int(prev.get("lesson_number") or 1) + 1
    payload["min_recording_id"] = int(max_rec or 0)
    session.payload_json = json.dumps(payload, ensure_ascii=False)
    session.status = "in_progress"
    session.current_step = "revision"
    session.hide_text = False
    session.self_assessment = None
    session.submitted_at = None
    await db.flush()
    return session


async def refresh_today_session_payload(
    db: AsyncSession,
    *,
    user_id: int,
    programme: QuranProgramme,
) -> None:
    """Rebuild today's lesson list after plan settings change (not for completed sessions)."""
    day = datetime.now(timezone.utc).date()
    row = (
        await db.execute(
            select(QuranPersonalSession).where(
                QuranPersonalSession.programme_id == programme.id,
                QuranPersonalSession.scheduled_on == day,
            )
        )
    ).scalar_one_or_none()
    if not row or row.status in ("completed", "done"):
        return
    payload = await build_today_payload(db, user_id=user_id, programme=programme, on=day)
    row.payload_json = json.dumps(payload, ensure_ascii=False)


def programme_out(row: QuranProgramme, priors: list[QuranProgrammePrior] | None = None) -> dict[str, Any]:
    try:
        days = json.loads(row.days_json or "[]")
    except json.JSONDecodeError:
        days = []
    return {
        "id": row.id,
        "user_id": row.user_id,
        "student_id": row.student_id,
        "organisation_id": row.organisation_id,
        "status": row.status,
        "level": row.level,
        "goal_kind": row.goal_kind,
        "goal_chapter": row.goal_chapter,
        "goal_juz": row.goal_juz,
        "days": days,
        "session_minutes": row.session_minutes,
        "reminder_time": row.reminder_time,
        "reciter_id": row.reciter_id,
        "target_ayahs": row.target_ayahs,
        "new_limit": row.new_limit,
        "starts_on": row.starts_on.isoformat() if row.starts_on else None,
        "reads_independently": row.reads_independently,
        "goal": getattr(row, "goal", None) or "memorize",
        "track": getattr(row, "track", None) or "self_study",
        "start_surah": getattr(row, "start_surah", None),
        "start_juz": getattr(row, "start_juz", None),
        "juz": row.goal_juz,
        "days_per_week": getattr(row, "days_per_week", None) or len(days),
        "minutes_per_day": getattr(row, "minutes_per_day", None) or row.session_minutes,
        "paused_at": row.paused_at.isoformat() if row.paused_at else None,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "priors": [
            {
                "chapter_number": p.chapter_number,
                "ayah_from": p.ayah_from,
                "ayah_to": p.ayah_to,
            }
            for p in (priors or [])
        ],
    }


def personal_session_out(row: QuranPersonalSession) -> dict[str, Any]:
    payload = {}
    if row.payload_json:
        try:
            payload = json.loads(row.payload_json)
        except json.JSONDecodeError:
            payload = {}
    return {
        "id": row.id,
        "programme_id": row.programme_id,
        "scheduled_on": row.scheduled_on.isoformat() if row.scheduled_on else None,
        "status": row.status,
        "current_step": row.current_step,
        "hide_text": row.hide_text,
        "payload": payload,
        "self_assessment": row.self_assessment,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
    }
