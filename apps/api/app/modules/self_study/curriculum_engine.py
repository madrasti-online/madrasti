"""Deterministic personal curriculum + schedule. Never invents unsuitable lessons."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import (
    SelfStudyCurriculum,
    SelfStudySchedule,
    SelfStudySession,
    SelfStudySkillMapEntry,
)
from app.models.study import StudyLesson


async def approved_mapped_lessons(
    db: AsyncSession,
    *,
    skill_ids: list[str] | None = None,
    independent_only: bool = False,
    age_band: str | None = None,
) -> tuple[list[SelfStudySkillMapEntry], list[dict[str, Any]]]:
    stmt = select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
    rows = (await db.execute(stmt)).scalars().all()
    gaps: list[dict[str, Any]] = []
    out: list[SelfStudySkillMapEntry] = []
    for row in rows:
        if skill_ids and row.skill_id not in skill_ids:
            continue
        if independent_only and not row.independent_study_suitable:
            continue
        if age_band:
            bands = json.loads(row.age_bands_json or "[]")
            if bands and age_band not in bands and age_band != "adult":
                continue
        lesson = await db.get(StudyLesson, row.lesson_id)
        if lesson is None or lesson.status != "published":
            gaps.append(
                {
                    "code": "mapped_lesson_unavailable",
                    "lesson_id": row.lesson_id,
                    "skill_id": row.skill_id,
                }
            )
            continue
        out.append(row)
    out.sort(key=lambda r: (r.sequence_hint, r.id))
    if skill_ids:
        found = {r.skill_id for r in out}
        for sid in skill_ids:
            if sid not in found:
                gaps.append({"code": "missing_approved_skill_content", "skill_id": sid})
    return out, gaps


async def generate_curriculum(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    goals: list[str] | None = None,
    focus_skills: list[str] | None = None,
) -> SelfStudyCurriculum:
    profile = {}
    if learner.profile_json:
        try:
            profile = json.loads(learner.profile_json)
        except json.JSONDecodeError:
            profile = {}
    qn = profile.get("questionnaire") or {}
    goals = goals or qn.get("learning_goals") or ["comprehensive"]
    independent = qn.get("studies_independently") in ("yes", "mostly") or qn.get("adult_assistance_available") == "no"
    focus = focus_skills or []
    if not focus:
        # Map goals to placement skill ids
        goal_map = {
            "reading": "reading",
            "writing": "writing",
            "vocabulary": "vocabulary",
            "grammar": "grammar",
            "listening": "listening",
            "speaking": "speaking",
            "comprehensive": None,
        }
        for g in goals:
            sk = goal_map.get(g)
            if sk:
                focus.append(sk)
        if not focus:
            focus = ["letters", "vowels", "word_decoding", "vocabulary", "reading"]

    entries, gaps = await approved_mapped_lessons(
        db,
        skill_ids=focus,
        independent_only=independent,
        age_band=learner.age_band,
    )

    # Never invent lessons — if empty, curriculum stays draft with gaps only
    items = [
        {
            "lesson_id": e.lesson_id,
            "skill_id": e.skill_id,
            "estimated_minutes": e.estimated_minutes,
            "requires_adult_assistance": e.requires_adult_assistance,
            "objectives_ar": e.learning_objective_ar,
        }
        for e in entries
    ]

    # Archive previous active
    prev = (
        await db.execute(
            select(SelfStudyCurriculum).where(
                SelfStudyCurriculum.learner_id == learner.id,
                SelfStudyCurriculum.status == "active",
            )
        )
    ).scalars().all()
    version = 1
    for p in prev:
        p.status = "archived"
        version = max(version, int(p.version or 1) + 1)

    status = "active" if items else "draft"
    if not items:
        gaps.append(
            {
                "code": "no_suitable_approved_content",
                "message_en": "No approved mapped lessons available for this learner. Curriculum not invented.",
                "message_ar": "لا توجد دروس معتمدة مناسبة. لم يُنشأ منهج اختلاقي.",
            }
        )

    cur = SelfStudyCurriculum(
        learner_id=learner.id,
        version=version,
        status=status,
        source="deterministic",
        goals_json=json.dumps(goals, ensure_ascii=False),
        coverage_gaps_json=json.dumps(gaps, ensure_ascii=False),
        items_json=json.dumps(items, ensure_ascii=False),
    )
    db.add(cur)
    await db.flush()
    return cur


async def upsert_schedule(
    db: AsyncSession,
    learner_id: int,
    *,
    study_days: list[str],
    session_minutes: int,
    pace: str = "steady",
    timezone_name: str = "UTC",
) -> SelfStudySchedule:
    row = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
    ).scalar_one_or_none()
    if row is None:
        row = SelfStudySchedule(learner_id=learner_id)
        db.add(row)
    row.study_days_json = json.dumps(study_days)
    row.session_minutes = session_minutes
    row.pace = pace
    row.timezone = timezone_name
    await db.flush()
    return row


_DAY_MAP = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


async def materialise_upcoming_sessions(
    db: AsyncSession,
    learner: SelfStudyLearner,
    curriculum: SelfStudyCurriculum,
    schedule: SelfStudySchedule,
    *,
    weeks: int = 4,
) -> list[SelfStudySession]:
    items = json.loads(curriculum.items_json or "[]")
    days = json.loads(schedule.study_days_json or "[]")
    weekday_set = {_DAY_MAP[d] for d in days if d in _DAY_MAP}
    if not weekday_set or not items:
        return []

    # Remove future upcoming to rebuild (do not touch completed history)
    existing_future = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.status == "upcoming",
                SelfStudySession.scheduled_on >= date.today(),
            )
        )
    ).scalars().all()
    for s in existing_future:
        await db.delete(s)

    completed_count = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.status == "completed",
                SelfStudySession.session_kind == "lesson",
            )
        )
    ).scalars().all()
    completed_lessons = len(completed_count)

    created: list[SelfStudySession] = []
    cursor = date.today()
    end = cursor + timedelta(days=weeks * 7)
    item_idx = completed_lessons % max(len(items), 1)
    # After every 4 completed lessons, the next scheduled slot is a cumulative review.
    lessons_since_review = 4 if completed_lessons > 0 and completed_lessons % 4 == 0 else (completed_lessons % 4)
    seq = 0
    while cursor <= end and items:
        if cursor.weekday() in weekday_set:
            kind = "lesson"
            lesson_id = None
            objectives = None
            if lessons_since_review >= 4:
                kind = "review"
                lessons_since_review = 0
                objectives = json.dumps({"type": "cumulative_review"}, ensure_ascii=False)
            else:
                item = items[item_idx % len(items)]
                lesson_id = item.get("lesson_id")
                objectives = json.dumps(
                    {"objectives_ar": item.get("objectives_ar"), "skill_id": item.get("skill_id")},
                    ensure_ascii=False,
                )
                item_idx += 1
                lessons_since_review += 1

            sess = SelfStudySession(
                learner_id=learner.id,
                curriculum_id=curriculum.id,
                scheduled_on=cursor,
                session_kind=kind,
                status="upcoming",
                lesson_id=lesson_id,
                objectives_json=objectives,
                sequence_index=seq,
            )
            db.add(sess)
            created.append(sess)
            seq += 1
        cursor += timedelta(days=1)

    # Monthly assessment marker on ~day 28
    monthly_on = date.today() + timedelta(days=28)
    db.add(
        SelfStudySession(
            learner_id=learner.id,
            curriculum_id=curriculum.id,
            scheduled_on=monthly_on,
            session_kind="monthly_assessment",
            status="upcoming",
            objectives_json=json.dumps({"type": "monthly_assessment"}, ensure_ascii=False),
            sequence_index=seq,
        )
    )
    await db.flush()
    return created


async def complete_session(
    db: AsyncSession,
    session: SelfStudySession,
    *,
    continue_position: dict[str, Any] | None = None,
) -> SelfStudySession:
    if session.status == "completed":
        return session
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    if continue_position is not None:
        session.continue_position_json = json.dumps(continue_position, ensure_ascii=False)
    await db.flush()
    return session


async def reschedule_missed(db: AsyncSession, learner_id: int) -> int:
    today = date.today()
    missed = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner_id,
                SelfStudySession.status == "upcoming",
                SelfStudySession.scheduled_on < today,
            )
        )
    ).scalars().all()
    schedule = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
    ).scalar_one_or_none()
    days = json.loads(schedule.study_days_json if schedule else "[]")
    weekday_set = {_DAY_MAP[d] for d in days if d in _DAY_MAP} or {0, 1, 2, 3, 4}
    moved = 0
    cursor = today
    for sess in missed:
        sess.status = "missed"
        # Find next free study day
        while cursor.weekday() not in weekday_set:
            cursor += timedelta(days=1)
        replacement = SelfStudySession(
            learner_id=learner_id,
            curriculum_id=sess.curriculum_id,
            scheduled_on=cursor,
            session_kind=sess.session_kind,
            status="upcoming",
            lesson_id=sess.lesson_id,
            objectives_json=sess.objectives_json,
            sequence_index=sess.sequence_index,
        )
        db.add(replacement)
        moved += 1
        cursor += timedelta(days=1)
    await db.flush()
    return moved
