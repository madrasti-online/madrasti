"""Skills map, curriculum, schedule, coach, inventory API routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import User
from app.models.self_study import PlacementSession, SelfStudyLearner
from app.models.self_study_curriculum import (
    SelfStudyCoachRecommendation,
    SelfStudyCurriculum,
    SelfStudySession,
    SelfStudySkillMapEntry,
)
from app.modules.self_study import access as ss_access
from app.modules.self_study import ai_coach
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import skill_map_batch
from app.modules.self_study import skills_taxonomy as tax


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
    prerequisites: list[str] = Field(default_factory=list)
    proficiency: str | None = None
    difficulty: int | None = None


class BulkApprovalBody(BaseModel):
    entry_ids: list[int] = Field(min_length=1)
    status: str = Field(pattern="^(approved|rejected|pending)$")


class ScheduleBody(BaseModel):
    study_days: list[str]
    session_minutes: int = Field(default=20, ge=5, le=120)
    pace: str = "steady"
    timezone: str = "UTC"


class CompleteSessionBody(BaseModel):
    continue_position: dict | None = None
    skill_scores: dict | None = None


class GenerateBody(BaseModel):
    use_deepseek: bool = True
    activate: bool = False


def register_curriculum_routes(router: APIRouter) -> None:
    @router.get("/admin/content-inventory")
    async def admin_content_inventory(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        include_lessons: bool = Query(default=False),
    ):
        report = await inv.audit_arabic_library(db)
        if not include_lessons:
            report = {k: v for k, v in report.items() if k != "lessons"}
        return report

    @router.get("/admin/skills-taxonomy")
    async def admin_skills_taxonomy(user: User = Depends(ss_access.require_self_study_admin)):
        return tax.taxonomy_summary()

    @router.post("/admin/skill-map/batch-propose")
    async def admin_batch_propose(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        limit: int | None = Query(default=None),
    ):
        result = await skill_map_batch.batch_propose_skill_map(db, limit=limit, only_unmapped=True)
        await db.commit()
        return result

    @router.get("/admin/skill-map")
    async def admin_list_skill_map(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        approval_status: str | None = None,
        skill_id: str | None = None,
        limit: int = Query(default=100, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
    ):
        return await skill_map_batch.list_skill_map(
            db, approval_status=approval_status, skill_id=skill_id, limit=limit, offset=offset
        )

    @router.get("/admin/skill-map/coverage")
    async def admin_skill_map_coverage(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        report = await inv.audit_arabic_library(db)
        by_skill_status: dict[str, dict[str, int]] = {}
        rows = (await db.execute(select(SelfStudySkillMapEntry))).scalars().all()
        for r in rows:
            by_skill_status.setdefault(r.skill_id, {})
            by_skill_status[r.skill_id][r.approval_status] = (
                by_skill_status[r.skill_id].get(r.approval_status, 0) + 1
            )
        pending = sum(1 for r in rows if r.approval_status == "pending")
        approved = sum(1 for r in rows if r.approval_status == "approved")
        return {
            "skills_map_total": len(rows),
            "pending": pending,
            "approved": approved,
            "rejected": sum(1 for r in rows if r.approval_status == "rejected"),
            "by_skill_status": by_skill_status,
            "unmapped_lesson_count": report["skills_map"]["unmapped_lesson_count"],
            "audited_lesson_count": report["audited_lesson_count"],
            "published_count": report["published_count"],
            "prerequisite_errors": tax.validate_prerequisite_graph(),
            "missing_category_bridge_skills": report["missing_category_bridge_skills"],
        }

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
            prerequisites_json=json.dumps(body.prerequisites, ensure_ascii=False),
            proficiency=body.proficiency,
            difficulty=body.difficulty,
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

    @router.post("/admin/skill-map/bulk-approval")
    async def admin_bulk_approval(
        body: BulkApprovalBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        result = await skill_map_batch.bulk_set_approval(
            db, entry_ids=body.entry_ids, status=body.status, admin_user_id=user.id
        )
        await db.commit()
        return result

    @router.post("/admin/skill-map/{entry_id}/approve")
    async def admin_approve_skill_map(
        entry_id: int,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        result = await skill_map_batch.bulk_set_approval(
            db, entry_ids=[entry_id], status="approved", admin_user_id=user.id
        )
        await db.commit()
        return {"id": entry_id, **result}

    @router.post("/admin/skill-map/{entry_id}/reject")
    async def admin_reject_skill_map(
        entry_id: int,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        result = await skill_map_batch.bulk_set_approval(
            db, entry_ids=[entry_id], status="rejected", admin_user_id=user.id
        )
        await db.commit()
        return {"id": entry_id, **result}

    @router.get("/admin/curricula")
    async def admin_list_curricula(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        learner_id: int | None = None,
        limit: int = Query(default=50, ge=1, le=200),
    ):
        stmt = select(SelfStudyCurriculum).order_by(SelfStudyCurriculum.id.desc()).limit(limit)
        if learner_id is not None:
            stmt = stmt.where(SelfStudyCurriculum.learner_id == learner_id)
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for c in rows:
            goals = {}
            try:
                goals = json.loads(c.goals_json or "{}")
            except json.JSONDecodeError:
                goals = {}
            items = json.loads(c.items_json or "[]")
            dist: dict[str, int] = {}
            for it in items:
                sid = it.get("skill_id") or "?"
                dist[sid] = dist.get(sid, 0) + 1
            out.append(
                {
                    "id": c.id,
                    "learner_id": c.learner_id,
                    "version": c.version,
                    "status": c.status,
                    "source": c.source,
                    "item_count": len(items),
                    "skill_distribution": dist,
                    "coverage_gaps": json.loads(c.coverage_gaps_json or "[]"),
                    "plan_meta": goals.get("plan_meta") if isinstance(goals, dict) else None,
                }
            )
        return {"curricula": out}

    @router.get("/admin/curricula/{curriculum_id}")
    async def admin_get_curriculum(
        curriculum_id: int,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        c = await db.get(SelfStudyCurriculum, curriculum_id)
        if c is None:
            raise HTTPException(status_code=404, detail="Curriculum not found")
        return {
            "id": c.id,
            "learner_id": c.learner_id,
            "version": c.version,
            "status": c.status,
            "source": c.source,
            "goals": json.loads(c.goals_json or "{}"),
            "items": json.loads(c.items_json or "[]"),
            "coverage_gaps": json.loads(c.coverage_gaps_json or "[]"),
        }

    @router.get("/admin/coach-recommendations")
    async def admin_coach_recs(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        limit: int = Query(default=50, ge=1, le=200),
    ):
        rows = (
            await db.execute(
                select(SelfStudyCoachRecommendation).order_by(SelfStudyCoachRecommendation.id.desc()).limit(limit)
            )
        ).scalars().all()
        return {
            "recommendations": [
                {
                    "id": r.id,
                    "learner_id": r.learner_id,
                    "trigger": r.trigger,
                    "status": r.status,
                    "provider": r.provider,
                    "validated_lesson_ids": json.loads(r.validated_lesson_ids_json or "[]"),
                    "rejected_invented_ids": json.loads(r.rejected_invented_ids_json or "[]"),
                    "reason": r.reason,
                }
                for r in rows
            ]
        }

    @router.post("/assessment/plan-preview")
    async def assessment_plan_preview(
        session_token: str = Query(...),
        lang: str = Query(default="en"),
        db: AsyncSession = Depends(get_db),
    ):
        """Public preview after anonymous assessment — uses approved map only; no invention."""
        if not ss_access.public_assessment_enabled() and not ss_access.module_enabled():
            # Allow when module enabled for allowlisted testing even if public flag off
            pass
        from app.modules.self_study import access as acc

        if not acc.public_assessment_enabled():
            # Still allow preview if session exists (session token is the capability)
            pass
        sess = (
            await db.execute(select(PlacementSession).where(PlacementSession.session_token == session_token))
        ).scalar_one_or_none()
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        if sess.status not in ("completed", "claimed"):
            raise HTTPException(status_code=409, detail="Assessment not completed")
        qn = json.loads(sess.questionnaire_json or "{}")
        result = json.loads(sess.result_json or "{}")
        age_band = None
        try:
            from app.modules.self_study import questionnaire as qmod

            age_band = qmod.age_band_from_answers(qn)
        except Exception:
            age_band = qn.get("age_band") or "7-9"
        preview = await cur_eng.build_plan_preview(
            db,
            questionnaire=qn,
            placement_result=result,
            age_band=age_band,
            lang=lang if lang in ("en", "ar") else "en",
        )
        # Strip internal diagnostics for public
        public = {
            "recommended_starting_point": preview.get("recommended_starting_point"),
            "skills_included": preview.get("skills_included"),
            "skills_additional_attention": preview.get("skills_additional_attention"),
            "learning_objectives_ar": preview.get("learning_objectives_ar"),
            "study_days": preview.get("study_days"),
            "session_minutes": preview.get("session_minutes"),
            "first_four_weeks": preview.get("first_four_weeks"),
            "item_count": preview.get("item_count"),
            "items_public": [
                {
                    "lesson_id": it.get("lesson_id"),
                    "external_id": it.get("external_id"),
                    "title": it.get("title"),
                    "skill_id": it.get("skill_id"),
                    "selection_reason": it.get("selection_reason"),
                    "weight": it.get("weight"),
                }
                for it in (preview.get("items") or [])
            ],
            "limitation": preview.get("limitation"),
            "sufficient_approved_content": preview.get("sufficient_approved_content"),
        }
        return public

    @router.post("/learners/{learner_id}/curriculum/generate")
    async def generate_curriculum(
        learner_id: int,
        body: GenerateBody | None = None,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        opts = body or GenerateBody()
        cur = await cur_eng.generate_curriculum(
            db, learner, use_deepseek=opts.use_deepseek, activate=opts.activate
        )
        await db.commit()
        await db.refresh(cur)
        return {
            "id": cur.id,
            "version": cur.version,
            "status": cur.status,
            "source": cur.source,
            "items": json.loads(cur.items_json or "[]"),
            "coverage_gaps": json.loads(cur.coverage_gaps_json or "[]"),
            "goals": json.loads(cur.goals_json or "{}"),
        }

    @router.post("/learners/{learner_id}/curriculum/activate")
    async def activate_curriculum(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_manage_subscription=True)
        cur = await cur_eng.activate_curriculum(db, learner_id)
        if cur is None:
            raise HTTPException(status_code=404, detail="No draft curriculum")
        await db.commit()
        return {"id": cur.id, "status": cur.status, "item_count": len(json.loads(cur.items_json or "[]"))}

    @router.get("/learners/{learner_id}/curriculum")
    async def get_curriculum(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        cur = (
            await db.execute(
                select(SelfStudyCurriculum)
                .where(SelfStudyCurriculum.learner_id == learner_id)
                .order_by(SelfStudyCurriculum.version.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if cur is None:
            return {"curriculum": None}
        return {
            "curriculum": {
                "id": cur.id,
                "version": cur.version,
                "status": cur.status,
                "source": cur.source,
                "items": json.loads(cur.items_json or "[]"),
                "coverage_gaps": json.loads(cur.coverage_gaps_json or "[]"),
                "goals": json.loads(cur.goals_json or "{}"),
            }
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
            "study_days": [
                {"id": d, "label_en": cur_eng.day_label(d, "en"), "label_ar": cur_eng.day_label(d, "ar")}
                for d in json.loads(sched.study_days_json)
            ],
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
                    SelfStudyCurriculum.status.in_(("active", "draft")),
                ).order_by(SelfStudyCurriculum.version.desc())
            )
        ).scalars().first()
        if cur is None:
            raise HTTPException(status_code=404, detail="No curriculum")
        items = json.loads(cur.items_json or "[]")
        if not items:
            raise HTTPException(
                status_code=409,
                detail="Cannot materialise an empty curriculum. Approve Skills Map content first.",
            )
        from app.models.self_study_curriculum import SelfStudySchedule

        sched = (
            await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
        ).scalar_one_or_none()
        if sched is None:
            raise HTTPException(status_code=404, detail="Schedule not configured")
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched)
        await db.commit()
        return {
            "created": len(sessions),
            "sessions": [
                {
                    "id": s.id,
                    "scheduled_on": s.scheduled_on.isoformat(),
                    "session_kind": s.session_kind,
                    "lesson_id": s.lesson_id,
                    "objectives": json.loads(s.objectives_json or "{}"),
                }
                for s in sessions
            ],
        }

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
                    "objectives": json.loads(s.objectives_json) if s.objectives_json else None,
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
        await cur_eng.complete_session(
            db, sess, continue_position=body.continue_position, skill_scores=body.skill_scores
        )
        await db.commit()
        return {"id": sess.id, "status": sess.status, "session_kind": sess.session_kind}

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
