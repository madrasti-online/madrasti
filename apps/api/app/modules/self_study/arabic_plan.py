"""Arabic self-study plan wizard API (reuses the curriculum engine; no new learning engine).

Plan settings live in the learner profile (``profile_json["arabic_plan"]``); the schedule, curriculum
and sessions use the existing Self Study tables. Editing re-plans only future sessions: completed
sessions, evidence and history are never touched.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.self_study import PlacementSession, SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCurriculum, SelfStudySchedule, SelfStudySession
from app.modules.self_study import access as ss_access
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import entitlements as ss_ent
from app.modules.self_study import skills_taxonomy as tax

GOALS = ("reading", "writing", "vocabulary", "grammar", "morphology", "listening", "comprehension", "comprehensive")
DAY_IDS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
MINUTES_MIN, MINUTES_MAX = 10, 60

# Placement weaknesses -> the goal that addresses them (recommendations come from real results).
SKILL_TO_GOAL = {
    "letters": "reading",
    "letter_sounds": "reading",
    "vowels": "reading",
    "word_decoding": "reading",
    "reading": "reading",
    "reading_comprehension": "comprehension",
    "writing": "writing",
    "spelling": "writing",
    "vocabulary": "vocabulary",
    "grammar": "grammar",
    "syntax": "grammar",
    "morphology": "morphology",
    "listening": "listening",
}


class ArabicPlanIn(BaseModel):
    goals: list[str] = Field(default_factory=lambda: ["comprehensive"])
    study_days: list[str] = Field(default_factory=lambda: ["mon", "tue", "wed", "thu"])
    session_minutes: int = Field(default=20, ge=MINUTES_MIN, le=MINUTES_MAX)
    start_on: date | None = None
    reminder_time: str | None = None


def _profile(learner: SelfStudyLearner) -> dict[str, Any]:
    return cur_eng._profile(learner)


def _clean(body: ArabicPlanIn) -> ArabicPlanIn:
    goals = [g for g in dict.fromkeys(body.goals) if g in GOALS] or ["comprehensive"]
    if "comprehensive" in goals and len(goals) > 1:
        goals = [g for g in goals if g != "comprehensive"]
    days = [d for d in DAY_IDS if d in set(body.study_days)]
    if not days:
        raise HTTPException(status_code=400, detail="Pick at least one study day")
    if body.reminder_time and len(body.reminder_time) != 5:
        raise HTTPException(status_code=400, detail="Reminder time must be HH:MM")
    return ArabicPlanIn(
        goals=goals,
        study_days=days,
        session_minutes=body.session_minutes,
        start_on=body.start_on,
        reminder_time=body.reminder_time or None,
    )


def _placement(profile: dict[str, Any]) -> dict[str, Any]:
    sig = cur_eng._placement_signals(profile)
    result = sig["result"]
    weak = [s for s in sig["weak_ids"] if s in tax.SKILLS]
    recommended: list[str] = []
    for s in weak:
        g = SKILL_TO_GOAL.get(s)
        if g and g not in recommended:
            recommended.append(g)
    return {
        "has_result": bool(result),
        "starting_level": sig["starting_level"],
        "strengths": [s for s in sig["strength_ids"] if s in tax.SKILLS],
        "weak": weak,
        "limited": [s for s in sig["limited_ids"] if s in tax.SKILLS],
        "recommended_goals": recommended or (["comprehensive"] if result else []),
    }


async def _entitled(db: AsyncSession, user: User, learner: SelfStudyLearner) -> bool:
    if user.global_role == GlobalRole.platform_admin:
        return True
    both = {e.strip().lower() for e in (settings.self_study_menu_both_emails or "").split(",") if e.strip()}
    owner = await db.get(User, learner.user_id) if learner.user_id else None
    if owner and (owner.email or "").strip().lower() in both:
        return True
    ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
    return bool(ent and ent.get("arabic_access"))


async def _require_entitled(db: AsyncSession, user: User, learner: SelfStudyLearner) -> None:
    if not await _entitled(db, user, learner):
        raise HTTPException(status_code=403, detail="Arabic self-study needs an Arabic or Complete subscription")


async def _latest_curriculum(db: AsyncSession, learner_id: int) -> SelfStudyCurriculum | None:
    return (
        await db.execute(
            select(SelfStudyCurriculum)
            .where(
                SelfStudyCurriculum.learner_id == learner_id,
                SelfStudyCurriculum.status.in_(("active", "draft")),
            )
            .order_by(SelfStudyCurriculum.version.desc())
            .limit(1)
        )
    ).scalars().first()


def _lite_item(it: dict[str, Any]) -> dict[str, Any]:
    return {
        "lesson_id": it.get("lesson_id"),
        "title": it.get("title"),
        "skill_id": it.get("skill_id"),
        "estimated_minutes": it.get("estimated_minutes"),
        "why": it.get("selection_reason"),
        "why_ar": it.get("selection_reason_ar"),
    }


def _path_by_skill(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    order: list[str] = []
    agg: dict[str, dict[str, Any]] = {}
    for it in items:
        sk = it.get("skill_id") or "other"
        if sk not in agg:
            agg[sk] = {"skill": sk, "lessons": 0, "minutes": 0}
            order.append(sk)
        agg[sk]["lessons"] += 1
        agg[sk]["minutes"] += int(it.get("estimated_minutes") or 15)
    return [agg[s] for s in order]


async def _preview(db: AsyncSession, learner: SelfStudyLearner, body: ArabicPlanIn, lang: str) -> dict[str, Any]:
    profile = _profile(learner)
    placement_result = profile.get("placement_result") or {}
    if not placement_result:
        raise HTTPException(status_code=409, detail="Take the placement assessment first")
    qn = {**(profile.get("questionnaire") or {}), "learning_goals": body.goals}
    pv = await cur_eng.build_plan_preview(
        db,
        questionnaire=qn,
        placement_result=placement_result,
        age_band=learner.age_band,
        study_days=body.study_days,
        session_minutes=body.session_minutes,
        lang=lang if lang in ("en", "ar") else "en",
        start_on=body.start_on,
    )
    items = [_lite_item(i) for i in (pv.get("items") or [])]
    weeks = pv.get("first_four_weeks") or []
    lesson_days = [w for w in weeks if w.get("session_kind") == "lesson"]
    return {
        "starting_level": pv.get("recommended_starting_point"),
        "goals": body.goals,
        "skills_included": pv.get("skills_included") or [],
        "skills_attention": pv.get("skills_additional_attention") or [],
        "objectives_ar": pv.get("learning_objectives_ar") or [],
        "study_days": body.study_days,
        "session_minutes": body.session_minutes,
        "weekly_minutes": body.session_minutes * len(body.study_days),
        "start_on": (body.start_on or date.today()).isoformat(),
        "item_count": len(items),
        "path": _path_by_skill(items),
        "items": items[:40],
        "first_four_weeks": weeks,
        "lesson_sessions": len(lesson_days),
        "milestones": [w for w in weeks if w.get("session_kind") in ("review", "monthly_assessment")],
        "sufficient_content": bool(pv.get("sufficient_approved_content")),
        "limitation": (
            {
                "en": "Your personalised path will appear once educators approve lessons that match your level and goals. Nothing is invented in the meantime.",
                "ar": "سيظهر مسارك الشخصي بعد أن يعتمد المعلمون دروسًا تناسب مستواك وأهدافك. لن نختلق دروسًا في الأثناء.",
            }
            if pv.get("limitation")
            else None
        ),
        "coverage_gaps": pv.get("coverage_gaps") or [],
    }


def _session_row(s: SelfStudySession) -> dict[str, Any]:
    obj = json.loads(s.objectives_json or "{}")
    return {
        "id": s.id,
        "scheduled_on": s.scheduled_on.isoformat(),
        "session_kind": s.session_kind,
        "status": s.status,
        "lesson_id": s.lesson_id,
        "titles": [t for t in (obj.get("titles") or []) if t],
        "skills": [k for k in (obj.get("skills") or []) if k],
        "minutes": obj.get("estimated_minutes"),
    }


def _real_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Only items backed by an approved lesson; locked placeholders are never scheduled."""
    return [i for i in items if i.get("lesson_id")]


async def _overview(db: AsyncSession, user: User, learner: SelfStudyLearner) -> dict[str, Any]:
    profile = _profile(learner)
    plan = profile.get("arabic_plan")
    placement = _placement(profile)
    cur = await _latest_curriculum(db, learner.id)
    all_items = json.loads(cur.items_json or "[]") if cur else []
    items = _real_items(all_items)
    today = date.today()

    sessions = (
        await db.execute(
            select(SelfStudySession)
            .where(SelfStudySession.learner_id == learner.id)
            .order_by(SelfStudySession.scheduled_on, SelfStudySession.id)
        )
    ).scalars().all()
    done_lessons: set[int] = set()
    for s in sessions:
        if s.status == "completed" and s.session_kind == "lesson":
            obj = json.loads(s.objectives_json or "{}")
            for lid in obj.get("lesson_ids") or ([s.lesson_id] if s.lesson_id else []):
                if lid:
                    done_lessons.add(int(lid))
    progress: dict[str, dict[str, Any]] = {}
    for it in items:
        sk = it.get("skill_id") or "other"
        row = progress.setdefault(sk, {"skill": sk, "planned": 0, "completed": 0})
        row["planned"] += 1
        if it.get("lesson_id") and int(it["lesson_id"]) in done_lessons:
            row["completed"] += 1

    upcoming = [s for s in sessions if s.status in ("upcoming", "in_progress") and s.scheduled_on >= today]
    week_end = today + timedelta(days=7)
    state = "none"
    if plan:
        state = "paused" if plan.get("paused") else ("active" if items else "waiting_content")
    return {
        "learner_id": learner.id,
        "entitled": await _entitled(db, user, learner),
        "placement": placement,
        "plan": plan,
        "state": state,
        "curriculum": (
            {
                "id": cur.id,
                "version": cur.version,
                "status": cur.status,
                "item_count": len(items),
                "locked_count": len(all_items) - len(items),
                "coverage_gaps": json.loads(cur.coverage_gaps_json or "[]"),
            }
            if cur
            else None
        ),
        "skills_progress": list(progress.values()),
        "upcoming": [_session_row(s) for s in upcoming[:6]],
        "week": [_session_row(s) for s in upcoming if s.scheduled_on < week_end],
        "completed_sessions": sum(1 for s in sessions if s.status == "completed"),
        "missed_count": sum(1 for s in sessions if s.status == "upcoming" and s.scheduled_on < today),
        "today": today.isoformat(),
    }


async def _materialise(
    db: AsyncSession, learner: SelfStudyLearner, cur: SelfStudyCurriculum, start_on: date | None
) -> int:
    sched = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner.id))
    ).scalar_one_or_none()
    if sched is None or not _real_items(json.loads(cur.items_json or "[]")):
        stale = (
            await db.execute(
                select(SelfStudySession).where(
                    SelfStudySession.learner_id == learner.id,
                    SelfStudySession.status == "upcoming",
                    SelfStudySession.scheduled_on >= date.today(),
                )
            )
        ).scalars().all()
        for s in stale:
            await db.delete(s)
        return 0
    created = await cur_eng.materialise_upcoming_sessions(
        db, learner, cur, sched, start_on=start_on, lessons_only=True
    )
    return len(created)


class LessonDoneIn(BaseModel):
    lesson_id: int
    score_pct: int | None = None
    mistakes: list[dict] | None = None


def _session_lesson_ids(s: SelfStudySession) -> list[int]:
    obj = json.loads(s.objectives_json or "{}")
    ids = obj.get("lesson_ids") or [a.get("lesson_id") for a in (obj.get("activities") or [])]
    if not ids and s.lesson_id:
        ids = [s.lesson_id]
    return list(dict.fromkeys(int(i) for i in ids if i))


def register_arabic_plan_routes(router: APIRouter) -> None:
    @router.post("/sessions/{session_id}/lesson-done")
    async def lesson_done(
        session_id: int,
        body: LessonDoneIn,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Lesson player finished one lesson of a session; the session completes when all its lessons are done."""
        sess = await db.get(SelfStudySession, session_id)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        await ss_access.require_learner_access(db, user, sess.learner_id)
        lesson_ids = _session_lesson_ids(sess)
        if body.lesson_id not in lesson_ids:
            raise HTTPException(status_code=400, detail="Lesson is not part of this session")
        pos = json.loads(sess.continue_position_json or "{}") if sess.continue_position_json else {}
        done = set(int(x) for x in (pos.get("done_lesson_ids") or [])) | {body.lesson_id}
        pos["done_lesson_ids"] = sorted(done)
        remaining = [i for i in lesson_ids if i not in done]
        if sess.status != "completed":
            if remaining:
                sess.status = "in_progress"
                sess.continue_position_json = json.dumps(pos, ensure_ascii=False)
            else:
                await cur_eng.complete_session(db, sess, continue_position=pos)
        progression = None
        if body.score_pct is not None:
            from app.models.self_study import SelfStudyLearner
            from app.services.self_study_progression import record_progress

            learner = await db.get(SelfStudyLearner, sess.learner_id)
            if learner is not None:
                progression = await record_progress(
                    db,
                    learner,
                    score_pct=body.score_pct,
                    lesson_id=body.lesson_id,
                    mistakes=body.mistakes,
                )
        await db.commit()
        return {
            "session_id": sess.id,
            "status": sess.status,
            "session_complete": sess.status == "completed",
            "next_lesson_id": remaining[0] if remaining else None,
            "progression": progression,
        }

    @router.post("/arabic-plan/link-assessment")
    async def link_assessment(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Attach the caller's latest finished assessment to their own learner (created if missing)."""
        sess = (
            await db.execute(
                select(PlacementSession)
                .where(
                    PlacementSession.user_id == user.id,
                    PlacementSession.status.in_(("completed", "claimed")),
                    PlacementSession.result_json.is_not(None),
                )
                .order_by(PlacementSession.id.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if sess is None:
            raise HTTPException(status_code=404, detail="No finished assessment on this account")
        if sess.claimed_by_user_id not in (None, user.id):
            raise HTTPException(status_code=409, detail="Assessment belongs to another account")

        answers = json.loads(sess.questionnaire_json or "{}")
        learner = await ss_access.learner_for_user(db, user.id)
        if learner is None:
            learner = SelfStudyLearner(
                user_id=user.id,
                display_name=(user.full_name or "Learner").strip(),
                learner_kind="adult",
                age_band="adult",
                preferred_language=answers.get("preferred_language") or user.preferred_language or "ar",
                profile_json="{}",
                status="active",
            )
            db.add(learner)
            await db.flush()

        profile = _profile(learner)
        if profile.get("placement_session_id") != sess.id:
            profile["questionnaire"] = {**answers, **(profile.get("questionnaire") or {})}
            profile["placement_result"] = json.loads(sess.result_json or "{}")
            profile["placement_session_id"] = sess.id
            learner.profile_json = json.dumps(profile, ensure_ascii=False)
        if sess.status != "claimed":
            sess.status = "claimed"
            sess.claimed_by_user_id = user.id
            sess.claimed_learner_id = learner.id
            sess.claimed_at = datetime.now(timezone.utc)
        await db.commit()
        return {"learner_id": learner.id}

    @router.get("/learners/{learner_id}/arabic-plan")
    async def get_arabic_plan(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        return await _overview(db, user, learner)

    @router.post("/learners/{learner_id}/arabic-plan/preview")
    async def preview_arabic_plan(
        learner_id: int,
        body: ArabicPlanIn,
        lang: str = Query(default="en"),
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Wizard steps 4 and 5: the generated path and four-week preview. Writes nothing."""
        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        await _require_entitled(db, user, learner)
        return {"preview": await _preview(db, learner, _clean(body), lang)}

    @router.put("/learners/{learner_id}/arabic-plan")
    async def save_arabic_plan(
        learner_id: int,
        body: ArabicPlanIn,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Create or edit the plan. Only future sessions are rebuilt; history is preserved."""
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        await _require_entitled(db, user, learner)
        clean = _clean(body)
        profile = _profile(learner)
        if not profile.get("placement_result"):
            raise HTTPException(status_code=409, detail="Take the placement assessment first")

        now = datetime.now(timezone.utc).isoformat()
        prev = profile.get("arabic_plan") or {}
        profile["questionnaire"] = {
            **(profile.get("questionnaire") or {}),
            "learning_goals": clean.goals,
            "study_days": clean.study_days,
            "session_minutes": clean.session_minutes,
        }
        profile["arabic_plan"] = {
            "goals": clean.goals,
            "study_days": clean.study_days,
            "session_minutes": clean.session_minutes,
            "start_on": clean.start_on.isoformat() if clean.start_on else None,
            "reminder_time": clean.reminder_time,
            "paused": False,
            "created_at": prev.get("created_at") or now,
            "updated_at": now,
        }
        learner.profile_json = json.dumps(profile, ensure_ascii=False)

        cur = await cur_eng.generate_curriculum(db, learner, goals=clean.goals, use_deepseek=False, activate=True)
        await cur_eng.upsert_schedule(
            db,
            learner.id,
            study_days=clean.study_days,
            session_minutes=clean.session_minutes,
            pace="steady",
            timezone_name="UTC",
        )
        created = await _materialise(db, learner, cur, clean.start_on)
        await db.commit()
        await db.refresh(learner)
        out = await _overview(db, user, learner)
        out["sessions_created"] = created
        return out

    @router.post("/learners/{learner_id}/arabic-plan/pause")
    async def pause_arabic_plan(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        profile = _profile(learner)
        plan = profile.get("arabic_plan")
        if not plan:
            raise HTTPException(status_code=404, detail="No plan")
        plan["paused"] = True
        plan["updated_at"] = datetime.now(timezone.utc).isoformat()
        learner.profile_json = json.dumps(profile, ensure_ascii=False)
        future = (
            await db.execute(
                select(SelfStudySession).where(
                    SelfStudySession.learner_id == learner.id,
                    SelfStudySession.status == "upcoming",
                    SelfStudySession.scheduled_on >= date.today(),
                )
            )
        ).scalars().all()
        for s in future:
            await db.delete(s)
        await db.commit()
        await db.refresh(learner)
        return await _overview(db, user, learner)

    @router.post("/learners/{learner_id}/arabic-plan/resume")
    async def resume_arabic_plan(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        await _require_entitled(db, user, learner)
        profile = _profile(learner)
        plan = profile.get("arabic_plan")
        if not plan:
            raise HTTPException(status_code=404, detail="No plan")
        plan["paused"] = False
        plan["updated_at"] = datetime.now(timezone.utc).isoformat()
        learner.profile_json = json.dumps(profile, ensure_ascii=False)
        cur = await _latest_curriculum(db, learner.id)
        if cur is not None:
            await _materialise(db, learner, cur, None)
        await db.commit()
        await db.refresh(learner)
        return await _overview(db, user, learner)
