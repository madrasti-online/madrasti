"""Skills map, curriculum, schedule, coach API routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import User
from app.models.self_study_curriculum import SelfStudyCurriculum, SelfStudySession, SelfStudySkillMapEntry
from app.modules.self_study import access as ss_access
from app.modules.self_study import ai_coach
from app.modules.self_study import curriculum_engine as cur_eng


class SkillMapBody(BaseModel):
    skill_id: str
    lesson_id: int
    learning_objective_ar: str | None = None
    age_bands: list[str] = Field(default_factory=list)
    requires_adult_assistance: bool = False
    has_audio: bool = False
    has_visual_explanation: bool = False
    independent_study_suitable: bool = False
    sequence_hint: int = 0
    estimated_minutes: int | None = None


class ScheduleBody(BaseModel):
    study_days: list[str]
    session_minutes: int = Field(default=20, ge=5, le=120)
    pace: str = "steady"
    timezone: str = "UTC"


class CompleteSessionBody(BaseModel):
    continue_position: dict | None = None


def register_curriculum_routes(router: APIRouter) -> None:
    @router.post("/admin/skill-map")
    async def admin_add_skill_map(
        body: SkillMapBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        row = SelfStudySkillMapEntry(
            skill_id=body.skill_id,
            lesson_id=body.lesson_id,
            learning_objective_ar=body.learning_objective_ar,
            age_bands_json=json.dumps(body.age_bands, ensure_ascii=False),
            requires_adult_assistance=body.requires_adult_assistance,
            has_audio=body.has_audio,
            has_visual_explanation=body.has_visual_explanation,
            independent_study_suitable=body.independent_study_suitable,
            sequence_hint=body.sequence_hint,
            estimated_minutes=body.estimated_minutes,
            approval_status="pending",
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "approval_status": row.approval_status}

    @router.post("/admin/skill-map/{entry_id}/approve")
    async def admin_approve_skill_map(
        entry_id: int,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from datetime import datetime, timezone

        row = await db.get(SelfStudySkillMapEntry, entry_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Skill map entry not found")
        row.approval_status = "approved"
        row.approved_by_user_id = user.id
        row.approved_at = datetime.now(timezone.utc)
        await db.commit()
        return {"id": row.id, "approval_status": "approved"}

    @router.post("/learners/{learner_id}/curriculum/generate")
    async def generate_curriculum(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        cur = await cur_eng.generate_curriculum(db, learner)
        await db.commit()
        await db.refresh(cur)
        return {
            "id": cur.id,
            "version": cur.version,
            "status": cur.status,
            "items": json.loads(cur.items_json or "[]"),
            "coverage_gaps": json.loads(cur.coverage_gaps_json or "[]"),
        }

    @router.put("/learners/{learner_id}/schedule")
    async def put_schedule(
        learner_id: int,
        body: ScheduleBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        sched = await cur_eng.upsert_schedule(
            db,
            learner_id,
            study_days=body.study_days,
            session_minutes=body.session_minutes,
            pace=body.pace,
            timezone_name=body.timezone,
        )
        await db.commit()
        return {
            "learner_id": learner_id,
            "study_days": json.loads(sched.study_days_json),
            "session_minutes": sched.session_minutes,
            "pace": sched.pace,
        }

    @router.post("/learners/{learner_id}/schedule/materialise")
    async def materialise(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        cur = (
            await db.execute(
                select(SelfStudyCurriculum).where(
                    SelfStudyCurriculum.learner_id == learner_id,
                    SelfStudyCurriculum.status == "active",
                )
            )
        ).scalar_one_or_none()
        if cur is None:
            raise HTTPException(status_code=404, detail="No active curriculum")
        from app.models.self_study_curriculum import SelfStudySchedule

        sched = (
            await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
        ).scalar_one_or_none()
        if sched is None:
            raise HTTPException(status_code=404, detail="Schedule not configured")
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched)
        await db.commit()
        return {"created": len(sessions)}

    @router.get("/learners/{learner_id}/sessions")
    async def list_sessions(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        rows = (
            await db.execute(
                select(SelfStudySession)
                .where(SelfStudySession.learner_id == learner_id)
                .order_by(SelfStudySession.scheduled_on, SelfStudySession.id)
            )
        ).scalars().all()
        return {
            "sessions": [
                {
                    "id": s.id,
                    "scheduled_on": s.scheduled_on.isoformat(),
                    "session_kind": s.session_kind,
                    "status": s.status,
                    "lesson_id": s.lesson_id,
                    "continue_position": json.loads(s.continue_position_json)
                    if s.continue_position_json
                    else None,
                }
                for s in rows
            ]
        }

    @router.post("/sessions/{session_id}/complete")
    async def complete_session(
        session_id: int,
        body: CompleteSessionBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        sess = await db.get(SelfStudySession, session_id)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        await ss_access.require_learner_access(db, user, sess.learner_id)
        await cur_eng.complete_session(db, sess, continue_position=body.continue_position)
        await db.commit()
        return {"id": sess.id, "status": sess.status}

    @router.post("/learners/{learner_id}/sessions/reschedule-missed")
    async def reschedule(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        n = await cur_eng.reschedule_missed(db, learner_id)
        await db.commit()
        return {"rescheduled": n}

    @router.post("/learners/{learner_id}/coach/recommend")
    async def coach_recommend(
        learner_id: int,
        trigger: str = "initial",
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        row = await ai_coach.recommend(db, learner, trigger=trigger, use_deepseek=True)
        await db.commit()
        await db.refresh(row)
        return {
            "id": row.id,
            "status": row.status,
            "provider": row.provider,
            "recommendation": json.loads(row.recommendation_json),
            "validated_lesson_ids": json.loads(row.validated_lesson_ids_json or "[]"),
            "rejected_invented_ids": json.loads(row.rejected_invented_ids_json or "[]"),
        }
