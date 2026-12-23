"""Personal programmes + revision queue for any authenticated user."""

from __future__ import annotations

import json
import math
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.models.academic import Enrollment
from app.models.quran import (
    QuranAyahMastery,
    QuranVerse,
    QuranPersonalSession,
    QuranProgramme,
    QuranProgrammePrior,
    QuranRecording,
    QuranReciter,
    QuranRevisionEvent,
)
from app.modules.quran import library as library_mod
from app.modules.quran import memorisation_defaults as mem_defaults
from app.modules.quran import player as player_mod
from app.modules.quran import revision_engine as engine
from app.modules.quran import settings_service as qsettings
from app.modules.quran.access import (
    require_platform_admin,
    require_quran_personal_access,
    student_profile_for_user,
)
from app.modules.quran.private_storage import absolute_path, save_recording_upload
from app.modules.quran.sessions import SESSION_STEPS, _recording_out


class ProgrammeIn(BaseModel):
    level: str = "beginner"
    goal_kind: str = "surah"
    goal_chapter: int | None = 1
    goal_juz: int | None = None
    days: list[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6])
    session_minutes: int | None = None
    reminder_time: str | None = None
    reciter_id: int | None = None
    target_ayahs: int | None = None
    new_limit: int | None = None
    priors: list[dict[str, int]] | None = None  # {chapter_number, ayah_from, ayah_to}
    starts_on: date | None = None
    reads_independently: bool | None = None
    goal: str | None = None
    track: str | None = None
    start_surah: int | None = None
    start_juz: int | None = None
    juz: int | None = None
    days_per_week: int | None = None
    minutes_per_day: int | None = None


class AdjustIn(BaseModel):
    days: list[int] | None = None
    session_minutes: int | None = None
    reminder_time: str | None = None
    reciter_id: int | None = None
    target_ayahs: int | None = None
    new_limit: int | None = None


class StepIn(BaseModel):
    step: str
    hide_text: bool | None = None


class SelfAssessIn(BaseModel):
    result: str = Field(description="mastered|needs_revision|needs_relearning")


class DefaultsIn(BaseModel):
    intervals_days: list[int] | None = None
    session_minutes: int | None = None
    default_repetitions: int | None = None
    new_limit: int | None = None
    max_catchup_days: int | None = None
    default_target_ayahs: int | None = None


async def _active_programme(db: AsyncSession, user_id: int) -> QuranProgramme | None:
    return (
        await db.execute(
            select(QuranProgramme)
            .where(QuranProgramme.user_id == user_id)
            .order_by(QuranProgramme.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


LEVEL_BASE_AYAHS = {"beginner": 3, "some": 5, "advanced": 7}
# Average ayah length (Uthmani characters incl. diacritics) the base counts are tuned for.
REFERENCE_AYAH_CHARS = 100


def _session_minutes(value: int | None, default: int) -> int:
    """Daily minutes chosen by the learner, kept inside the plan range."""
    raw = int(value or default)
    return max(5, min(120, raw))


def _level(raw: str | None) -> str:
    return raw if raw in LEVEL_BASE_AYAHS else "beginner"


def suggest_target_ayahs(level: str, minutes: int, avg_chars: float | None, *, needs_help: bool) -> int:
    """Deterministic daily new-ayah count from ability, available time and ayah length."""
    base = LEVEL_BASE_AYAHS.get(level, 3) * max(5, minutes) / 15
    if avg_chars:
        base *= min(2.0, max(0.4, REFERENCE_AYAH_CHARS / avg_chars))
    if needs_help:
        base *= 0.7
    return max(1, min(20, round(base)))


def _clean_priors(counts: dict[int, int], priors: list[dict[str, int]] | None) -> list[tuple[int, int, int]]:
    out: list[tuple[int, int, int]] = []
    for p in priors or []:
        try:
            ch = int(p["chapter_number"])
            lo = int(p.get("ayah_from") or 1)
            hi = int(p.get("ayah_to") or 0)
        except (KeyError, TypeError, ValueError):
            continue
        vmax = counts.get(ch) or 0
        if vmax <= 0:
            continue
        lo = max(1, lo)
        hi = min(vmax, hi if hi > 0 else vmax)
        if hi >= lo:
            out.append((ch, lo, hi))
    return out


async def _plan_numbers(db: AsyncSession, user_id: int, body: ProgrammeIn) -> dict[str, Any]:
    """Goal size, starting point and workload computed from the real Quran metadata."""
    from app.modules.quran.juz_ranges import ranges_for_goal

    defaults = await mem_defaults.get_defaults(db)
    ranges = ranges_for_goal(goal_kind=body.goal_kind, goal_chapter=body.goal_chapter, goal_juz=body.goal_juz)
    counts = await engine._chapter_verse_counts(db)
    goal_keys: list[str] = []
    for ch, a_from, a_to in ranges:
        vmax = counts.get(ch) or 0
        for n in range(max(1, a_from), min(vmax, a_to if a_to < 999 else vmax) + 1):
            goal_keys.append(f"{ch}:{n}")
    priors = _clean_priors(counts, body.priors)
    prior_keys = {f"{ch}:{n}" for ch, lo, hi in priors for n in range(lo, hi + 1)}
    mastered = set(
        (
            await db.execute(
                select(QuranAyahMastery.verse_key).where(
                    QuranAyahMastery.user_id == user_id, QuranAyahMastery.status == "mastered"
                )
            )
        ).scalars().all()
    )
    known = prior_keys | mastered
    remaining = [k for k in goal_keys if k not in known]

    avg_chars: float | None = None
    sample = remaining[:30]
    if sample:
        cfg = await qsettings.get_config(db)
        texts = (
            await db.execute(
                select(QuranVerse.text_uthmani).where(
                    QuranVerse.environment == cfg["environment"], QuranVerse.verse_key.in_(sample)
                )
            )
        ).scalars().all()
        lengths = [len(t) for t in texts if t]
        if lengths:
            avg_chars = sum(lengths) / len(lengths)

    level = _level(body.level)
    minutes = _session_minutes(body.session_minutes, int(defaults["session_minutes"]))
    days = sorted({int(d) for d in body.days if 0 <= int(d) <= 6})
    target = int(body.target_ayahs) if body.target_ayahs else suggest_target_ayahs(
        level, minutes, avg_chars, needs_help=body.reads_independently is False
    )
    start = body.starts_on or datetime.now(timezone.utc).date()
    first_week: list[dict[str, Any]] = []
    cursor = 0
    for i in range(7):
        d = start + timedelta(days=i)
        if d.weekday() not in days:
            continue
        chunk = remaining[cursor : cursor + target]
        cursor += len(chunk)
        first_week.append(
            {
                "date": d.isoformat(),
                "weekday": d.weekday(),
                "new_from": chunk[0] if chunk else None,
                "new_to": chunk[-1] if chunk else None,
                "new_count": len(chunk),
            }
        )
    per_week = target * len(days)
    return {
        "level": level,
        "goal_ayahs": len(goal_keys),
        "known_in_goal": len(goal_keys) - len(remaining),
        "remaining_ayahs": len(remaining),
        "revision_pool_ayahs": len(known),
        "starting_point": remaining[0] if remaining else None,
        "days": days,
        "session_minutes": minutes,
        "weekly_minutes": minutes * len(days),
        "target_ayahs": target,
        "avg_ayah_chars": round(avg_chars) if avg_chars else None,
        "study_days_needed": math.ceil(len(remaining) / target) if remaining else 0,
        "weeks_needed": math.ceil(len(remaining) / per_week) if remaining and per_week else None,
        "starts_on": start.isoformat(),
        "first_week": first_week,
        "priors": [{"chapter_number": c, "ayah_from": lo, "ayah_to": hi} for c, lo, hi in priors],
    }


async def _priors(db: AsyncSession, programme_id: int) -> list[QuranProgrammePrior]:
    return list(
        (
            await db.execute(
                select(QuranProgrammePrior).where(QuranProgrammePrior.programme_id == programme_id)
            )
        ).scalars().all()
    )


async def upsert_programme_for_user(db: AsyncSession, user: User, body: ProgrammeIn) -> dict[str, Any]:
    """Create or replace the personal Quran programme for this user."""
    await require_quran_personal_access(db)
    defaults = await mem_defaults.get_defaults(db)
    try:
        from app.modules.quran.juz_ranges import ranges_for_goal

        ranges_for_goal(
            goal_kind=body.goal_kind,
            goal_chapter=body.goal_chapter,
            goal_juz=body.goal_juz,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    linked = await student_profile_for_user(db, user)
    org_id = None
    if linked:
        enr = (
            await db.execute(
                select(Enrollment)
                .where(Enrollment.student_id == linked.id, Enrollment.status == "Active")
                .limit(1)
            )
        ).scalar_one_or_none()
        if enr:
            from app.models.academic import ClassGroup

            cg = await db.get(ClassGroup, enr.class_group_id)
            org_id = cg.organisation_id if cg else None

    numbers = await _plan_numbers(db, user.id, body)
    prog = await _active_programme(db, user.id)
    if not prog:
        prog = QuranProgramme(user_id=user.id)
        db.add(prog)
    prog.student_id = linked.id if linked else None
    prog.organisation_id = org_id
    prog.status = "active"
    prog.paused_at = None
    prog.level = numbers["level"]
    prog.starts_on = body.starts_on
    prog.reads_independently = body.reads_independently
    prog.goal_kind = body.goal_kind
    start_surah = body.start_surah or body.goal_chapter
    prog.goal_chapter = body.goal_chapter if body.goal_chapter is not None else start_surah
    prog.goal_juz = body.goal_juz or body.juz or body.start_juz
    saved_days = sorted({int(d) for d in body.days if 0 <= int(d) <= 6})
    prog.days_json = json.dumps(saved_days)
    minutes = _session_minutes(body.session_minutes or body.minutes_per_day, int(defaults["session_minutes"]))
    prog.session_minutes = minutes
    goal = (body.goal or prog.goal or "memorize").strip().lower()
    if goal not in ("memorize", "revision", "consolidation"):
        raise HTTPException(status_code=400, detail="goal must be memorize, revision, or consolidation")
    track = (body.track or prog.track or "self_study").strip().lower()
    if track not in ("self_study", "async_muhaffiz", "live_muhaffiz"):
        raise HTTPException(status_code=400, detail="track must be self_study, async_muhaffiz, or live_muhaffiz")
    prog.goal = goal
    prog.track = track
    prog.start_surah = start_surah
    prog.start_juz = body.start_juz or body.juz or body.goal_juz
    prog.days_per_week = int(body.days_per_week or len(saved_days) or 0)
    prog.minutes_per_day = minutes
    prog.reminder_time = body.reminder_time
    prog.reciter_id = body.reciter_id
    prog.target_ayahs = int(numbers["target_ayahs"])
    prog.new_limit = int(body.new_limit or numbers["target_ayahs"])
    await db.flush()

    old = await _priors(db, prog.id)
    for o in old:
        await db.delete(o)
    priors: list[QuranProgrammePrior] = []
    for p in numbers["priors"]:
        row = QuranProgrammePrior(
            programme_id=prog.id,
            chapter_number=int(p["chapter_number"]),
            ayah_from=int(p["ayah_from"]),
            ayah_to=int(p["ayah_to"]),
        )
        db.add(row)
        priors.append(row)
    await db.flush()
    await engine.seed_priors_as_mastered(db, user_id=user.id, priors=priors)
    keys = await engine.expand_goal_verse_keys(db, prog)
    await engine.ensure_learning_cards(db, user_id=user.id, verse_keys=keys)
    await engine.refresh_today_session_payload(db, user_id=user.id, programme=prog)
    await db.commit()
    await db.refresh(prog)
    return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}


async def programme_for_user_id(db: AsyncSession, user_id: int) -> dict[str, Any]:
    await require_quran_personal_access(db)
    prog = await _active_programme(db, user_id)
    if not prog:
        return {"programme": None}
    return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}


def register_personal_routes(router: APIRouter) -> None:
    @router.get("/me/status")
    async def me_status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        personal = await require_quran_personal_access(db, raise_http=False)
        from app.modules.quran.access import quran_school_status

        school = await quran_school_status(db)
        linked = await student_profile_for_user(db, user)
        prog = await _active_programme(db, user.id)
        return {
            "personal_ok": personal.get("mode") == "open",
            "personal_reason": personal.get("reason") or "",
            "school_ok": school.get("mode") == "open",
            "has_student_profile": bool(linked),
            "student_id": linked.id if linked else None,
            "programme": engine.programme_out(prog, await _priors(db, prog.id)) if prog else None,
        }

    @router.get("/admin/memorisation-defaults")
    async def get_mem_defaults(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        return await mem_defaults.get_defaults(db)

    @router.put("/admin/memorisation-defaults")
    async def put_mem_defaults(
        body: DefaultsIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        return await mem_defaults.put_defaults(db, body.model_dump(exclude_none=True))

    @router.get("/me/programme")
    async def get_programme(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            return {"programme": None}
        return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}

    @router.post("/me/programme/preview")
    async def preview_programme(
        body: ProgrammeIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        """Wizard step 5: what the plan will look like, without saving anything."""
        await require_quran_personal_access(db)
        try:
            return {"preview": await _plan_numbers(db, user.id, body)}
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e

    @router.put("/me/programme")
    async def upsert_programme(
        body: ProgrammeIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        return await upsert_programme_for_user(db, user, body)

    @router.post("/me/programme/pause")
    async def pause_programme(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            raise HTTPException(status_code=404, detail="No programme")
        prog.status = "paused"
        prog.paused_at = datetime.now(timezone.utc)
        await db.commit()
        return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}

    @router.post("/me/programme/resume")
    async def resume_programme(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            raise HTTPException(status_code=404, detail="No programme")
        prog.status = "active"
        prog.paused_at = None
        await db.commit()
        return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}

    @router.post("/me/programme/adjust")
    async def adjust_programme(
        body: AdjustIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            raise HTTPException(status_code=404, detail="No programme")
        if body.days is not None:
            prog.days_json = json.dumps(sorted({int(d) for d in body.days if 0 <= int(d) <= 6}))
        if body.session_minutes is not None:
            prog.session_minutes = _session_minutes(body.session_minutes, prog.session_minutes or 15)
            prog.minutes_per_day = prog.session_minutes
        if body.reminder_time is not None:
            prog.reminder_time = body.reminder_time
        if body.reciter_id is not None:
            prog.reciter_id = body.reciter_id
        if body.target_ayahs is not None:
            prog.target_ayahs = int(body.target_ayahs)
        if body.new_limit is not None:
            prog.new_limit = int(body.new_limit)
        # Drop future pending sessions so they regenerate with new settings
        today = datetime.now(timezone.utc).date()
        future = (
            await db.execute(
                select(QuranPersonalSession).where(
                    QuranPersonalSession.programme_id == prog.id,
                    QuranPersonalSession.scheduled_on > today,
                    QuranPersonalSession.status.in_(("pending",)),
                )
            )
        ).scalars().all()
        for s in future:
            await db.delete(s)
        await engine.refresh_today_session_payload(db, user_id=user.id, programme=prog)
        await db.commit()
        return {"programme": engine.programme_out(prog, await _priors(db, prog.id))}

    @router.get("/me/today")
    async def me_today(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            return {"programme": None, "session": None, "queue": None}
        try:
            session = await engine.get_or_create_today_session(db, user_id=user.id, programme=prog)
            await db.commit()
            await db.refresh(session)
        except RuntimeError as e:
            payload = await engine.build_today_payload(db, user_id=user.id, programme=prog)
            return {
                "programme": engine.programme_out(prog),
                "session": None,
                "queue": payload,
                "note": str(e),
            }
        payload = json.loads(session.payload_json or "{}")
        lesson_no, lesson_total = await engine.lesson_progress(db, user_id=user.id, programme=prog)
        return {
            "programme": engine.programme_out(prog),
            "session": engine.personal_session_out(session),
            "queue": payload,
            "lesson": {"number": lesson_no, "total": lesson_total, "ayahs": len(payload.get("all") or [])},
        }

    @router.get("/me/revision")
    async def me_revision(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        now = datetime.now(timezone.utc)
        due = (
            await db.execute(
                select(QuranAyahMastery)
                .where(
                    QuranAyahMastery.user_id == user.id,
                    QuranAyahMastery.due_at.is_not(None),
                    QuranAyahMastery.due_at <= now,
                )
                .order_by(QuranAyahMastery.due_at)
                .limit(200)
            )
        ).scalars().all()
        events = (
            await db.execute(
                select(QuranRevisionEvent)
                .where(QuranRevisionEvent.user_id == user.id)
                .order_by(QuranRevisionEvent.id.desc())
                .limit(50)
            )
        ).scalars().all()
        return {
            "due": [
                {
                    "verse_key": c.verse_key,
                    "status": c.status,
                    "interval_days": c.interval_days,
                    "due_at": c.due_at.isoformat() if c.due_at else None,
                    "last_result": c.last_result,
                }
                for c in due
            ],
            "history": [
                {
                    "verse_key": e.verse_key,
                    "result": e.result,
                    "kind": e.kind,
                    "interval_after": e.interval_after,
                    "created_at": e.created_at.isoformat() if e.created_at else None,
                }
                for e in events
            ],
        }

    @router.get("/me/progress")
    async def me_progress(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        rows = (
            await db.execute(select(QuranAyahMastery).where(QuranAyahMastery.user_id == user.id))
        ).scalars().all()
        by_status: dict[str, int] = {}
        by_chapter: dict[int, dict[str, int]] = {}
        for r in rows:
            by_status[r.status] = by_status.get(r.status, 0) + 1
            ch = by_chapter.setdefault(r.chapter_number, {"total": 0, "mastered": 0, "learning": 0})
            ch["total"] += 1
            if r.status == "mastered":
                ch["mastered"] += 1
            else:
                ch["learning"] += 1
        return {
            "by_status": by_status,
            "by_chapter": [
                {"chapter_number": k, **v} for k, v in sorted(by_chapter.items())
            ],
            "total_cards": len(rows),
        }

    @router.post("/me/sessions/start")
    async def start_today(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            raise HTTPException(status_code=400, detail="Create a programme first")
        if prog.starts_on and prog.starts_on > datetime.now(timezone.utc).date():
            raise HTTPException(status_code=400, detail=f"Your plan starts on {prog.starts_on.isoformat()}")
        try:
            session = await engine.get_or_create_today_session(db, user_id=user.id, programme=prog)
        except RuntimeError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        if session.status in ("pending", "completed", "done"):
            session.status = "in_progress"
            if session.current_step in ("done", ""):
                session.current_step = "revision"
                session.hide_text = False
        await db.commit()
        await db.refresh(session)
        return {"session": engine.personal_session_out(session), "programme": engine.programme_out(prog)}

    @router.post("/me/sessions/next")
    async def next_lesson(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        """Continue today with the next chunk of the surah (sized by session minutes)."""
        await require_quran_personal_access(db)
        prog = await _active_programme(db, user.id)
        if not prog:
            raise HTTPException(status_code=400, detail="Create a programme first")
        try:
            session = await engine.advance_to_next_lesson(db, user_id=user.id, programme=prog)
        except RuntimeError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        await db.commit()
        await db.refresh(session)
        return {"session": engine.personal_session_out(session), "programme": engine.programme_out(prog)}

    @router.get("/me/sessions/{session_id}")
    async def get_personal_session(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        session = await db.get(QuranPersonalSession, session_id)
        if not session or session.user_id != user.id:
            raise HTTPException(status_code=404, detail="Session not found")
        prog = await db.get(QuranProgramme, session.programme_id)
        payload = json.loads(session.payload_json or "{}")
        verse_keys = payload.get("all") or []
        # Build a compact player for first chapter in payload
        player = None
        if verse_keys:
            ch = int(str(verse_keys[0]).split(":")[0])
            try:
                player = await player_mod.play_chapter(
                    db, chapter_number=ch, reciter_db_id=prog.reciter_id if prog else None
                )
                wanted = set(verse_keys)
                player["verses"] = [v for v in (player.get("verses") or []) if v.get("verse_key") in wanted]
            except Exception as exc:  # noqa: BLE001
                player = {"error": str(exc)}
        lesson_no, lesson_total = (0, 0)
        if prog:
            lesson_no, lesson_total = await engine.lesson_progress(db, user_id=user.id, programme=prog)
        rec_q = select(QuranRecording).where(QuranRecording.personal_session_id == session.id)
        min_rec_id = int(payload.get("min_recording_id") or 0)
        if min_rec_id:
            # New lesson today: ignore recordings from earlier lessons.
            rec_q = rec_q.where(QuranRecording.id > min_rec_id)
        rec = (await db.execute(rec_q.order_by(QuranRecording.id.desc()).limit(1))).scalar_one_or_none()
        return {
            "session": engine.personal_session_out(session),
            "programme": engine.programme_out(prog) if prog else None,
            "lesson": {
                "number": lesson_no,
                "total": lesson_total,
                "ayahs": len(verse_keys),
            },
            "player": player,
            "recording": _recording_out(rec) if rec else None,
            "steps": list(SESSION_STEPS),
        }

    @router.patch("/me/sessions/{session_id}/step")
    async def personal_step(
        session_id: int,
        body: StepIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        session = await db.get(QuranPersonalSession, session_id)
        if not session or session.user_id != user.id:
            raise HTTPException(status_code=404, detail="Session not found")
        step = (body.step or "").strip().lower()
        if step not in SESSION_STEPS:
            raise HTTPException(status_code=400, detail="Invalid step")
        session.current_step = step
        if body.hide_text is not None:
            session.hide_text = bool(body.hide_text)
        elif step == "memorise":
            session.hide_text = True
        elif step in ("revision", "listen", "repeat", "compare"):
            session.hide_text = False
        if session.status == "pending":
            session.status = "in_progress"
        await db.commit()
        return {"session": engine.personal_session_out(session)}

    @router.post("/me/sessions/{session_id}/recording")
    async def personal_recording(
        session_id: int,
        file: UploadFile = File(...),
        duration_ms: int | None = Form(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        session = await db.get(QuranPersonalSession, session_id)
        if not session or session.user_id != user.id:
            raise HTTPException(status_code=404, detail="Session not found")
        from app.services.billing import charge_started_hour

        minutes = max(1, int((duration_ms or 60000) / 60000))
        await charge_started_hour(db, owner_user_id=user.id, learner_id=0, kind="recording", minutes=minutes)
        rel, mime, size, original = await save_recording_upload(
            organisation_id=0,
            assignment_id=session.programme_id,
            student_id=user.id,
            file=file,
            duration_ms=duration_ms,
        )
        old = (
            await db.execute(
                select(QuranRecording).where(
                    QuranRecording.personal_session_id == session.id,
                    QuranRecording.status == "draft",
                )
            )
        ).scalars().all()
        for o in old:
            try:
                absolute_path(o.storage_relpath).unlink(missing_ok=True)
            except OSError:
                pass
            await db.delete(o)
        rec = QuranRecording(
            organisation_id=None,
            assignment_id=None,
            session_id=None,
            personal_session_id=session.id,
            student_id=None,
            user_id=user.id,
            storage_relpath=rel,
            original_filename=original,
            mime_type=mime,
            byte_size=size,
            duration_ms=duration_ms,
            status="draft",
        )
        db.add(rec)
        session.current_step = "record"
        await db.commit()
        await db.refresh(rec)
        return {"recording": _recording_out(rec), "session": engine.personal_session_out(session)}

    @router.post("/me/sessions/{session_id}/self-assess")
    async def self_assess(
        session_id: int,
        body: SelfAssessIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        session = await db.get(QuranPersonalSession, session_id)
        if not session or session.user_id != user.id:
            raise HTTPException(status_code=404, detail="Session not found")
        result = (body.result or "").strip().lower()
        if result not in ("mastered", "needs_revision", "needs_relearning"):
            raise HTTPException(status_code=400, detail="Invalid result")
        payload = json.loads(session.payload_json or "{}")
        keys = list(payload.get("all") or [])
        if not keys:
            raise HTTPException(status_code=400, detail="Session has no ayahs")
        out = await engine.apply_assessment_result(
            db,
            user_id=user.id,
            verse_keys=keys,
            result=result,
            kind="self",
            session_id=session.id,
            source="personal",
        )
        now = datetime.now(timezone.utc)
        session.self_assessment = result
        session.status = "completed"
        session.current_step = "done"
        session.submitted_at = now
        rec = (
            await db.execute(
                select(QuranRecording)
                .where(QuranRecording.personal_session_id == session.id)
                .order_by(QuranRecording.id.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if rec:
            rec.status = "submitted"
            rec.submitted_at = now
        await db.commit()
        return {"session": engine.personal_session_out(session), "srs": out}

    @router.get("/me/library/chapters")
    async def me_chapters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        chapters = await library_mod.list_chapters(db)
        return {"chapters": chapters, "count": len(chapters)}

    @router.get("/me/player/chapter/{chapter_number}")
    async def me_player(
        chapter_number: int,
        reciter_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        try:
            return await player_mod.play_chapter(db, chapter_number=chapter_number, reciter_db_id=reciter_id)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @router.get("/me/reciters")
    async def me_reciters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        rows = (
            await db.execute(
                select(QuranReciter)
                .where(
                    (QuranReciter.enabled_listening.is_(True))
                    | (QuranReciter.enabled_sync_memorisation.is_(True))
                )
                .order_by(QuranReciter.enabled_sync_memorisation.desc(), QuranReciter.name_en)
            )
        ).scalars().all()
        return {
            "reciters": [
                {
                    "id": r.id,
                    "name_en": r.name_en,
                    "name_ar": r.name_ar,
                    "enabled_listening": r.enabled_listening,
                    "enabled_sync_memorisation": r.enabled_sync_memorisation,
                }
                for r in rows
            ]
        }
