"""Skills map, curriculum, schedule, coach, inventory API routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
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
    status: str = Field(pattern="^(approved|rejected|pending|fixture)$")


class ScheduleBody(BaseModel):
    study_days: list[str]
    session_minutes: int = Field(default=20, ge=5, le=120)
    pace: str = "steady"
    timezone: str = "UTC"


class CompleteSessionBody(BaseModel):
    continue_position: dict | None = None
    skill_scores: dict | None = None


class SessionProgressBody(BaseModel):
    continue_position: dict
    status: str | None = Field(default=None, pattern="^(upcoming|in_progress|completed)$")


class SessionStepBody(BaseModel):
    step_key: str
    activity_score: dict | None = None
    answers: dict | None = None


class QuranAttemptBody(BaseModel):
    verse_key: str
    phase: str = Field(pattern="^(listening|repetition|recall|recording|self_check)$")
    result: str
    self_reported: bool = False


class GenerateBody(BaseModel):
    use_deepseek: bool = True
    activate: bool = False


class D8RevertBody(BaseModel):
    """Confirm D8 migration of suspected test approvals → fixture (or pending)."""
    confirm: bool = False
    target_status: str = Field(default="fixture", pattern="^(fixture|pending)$")
    dry_run: bool = True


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

    @router.get("/admin/objective-graph")
    async def admin_objective_graph(user: User = Depends(ss_access.require_self_study_admin)):
        from app.modules.self_study import objective_graph as ograph
        from app.modules.self_study import proficiency_mapping as pmap

        return {
            "objective_graph": ograph.graph_document(),
            "proficiency_mapping": pmap.mapping_document(),
        }

    @router.get("/admin/skill-map/test-approvals-inventory")
    async def admin_test_approvals_inventory(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        """D8: inventory suspected test Skills Map approvals (read-only)."""
        from app.models import User as UserModel

        rows = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()
        suspected = []
        for r in rows:
            approver = await db.get(UserModel, r.approved_by_user_id) if r.approved_by_user_id else None
            email = (approver.email if approver else "") or ""
            test_like = email.endswith("@test.local") or "ss-admin-" in email or "ss-cur-" in email
            suspected.append(
                {
                    "id": r.id,
                    "lesson_id": r.lesson_id,
                    "skill_id": r.skill_id,
                    "approved_by_user_id": r.approved_by_user_id,
                    "approver_email": email or None,
                    "approved_at": r.approved_at.isoformat() if r.approved_at else None,
                    "suspected_test_approval": test_like,
                }
            )
        return {
            "approved_total": len(rows),
            "suspected_test_count": sum(1 for s in suspected if s["suspected_test_approval"]),
            "genuine_or_unknown_count": sum(1 for s in suspected if not s["suspected_test_approval"]),
            "items": suspected,
            "note": "Read-only inventory. Revert only confirmed test rows with explicit admin action + audit backup.",
        }

    @router.post("/admin/skill-map/d8-migrate-test-approvals")
    async def admin_d8_migrate_test_approvals(
        body: D8RevertBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        """D8: backup + migrate confirmed test Skills Map approvals away from 'approved'."""
        from datetime import datetime, timezone
        from pathlib import Path

        from app.models import User as UserModel

        rows = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()
        migrate: list[SelfStudySkillMapEntry] = []
        backup_items: list[dict] = []
        for r in rows:
            approver = await db.get(UserModel, r.approved_by_user_id) if r.approved_by_user_id else None
            email = (approver.email if approver else "") or ""
            test_like = email.endswith("@test.local") or "ss-admin-" in email or "ss-cur-" in email
            if not test_like:
                continue
            migrate.append(r)
            backup_items.append(
                {
                    "id": r.id,
                    "lesson_id": r.lesson_id,
                    "skill_id": r.skill_id,
                    "approval_status": r.approval_status,
                    "approved_by_user_id": r.approved_by_user_id,
                    "approver_email": email,
                    "approved_at": r.approved_at.isoformat() if r.approved_at else None,
                }
            )
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        backup_path = (
            Path(__file__).resolve().parents[5]
            / "content"
            / "exports"
            / f"ss_skill_map_d8_backup_{stamp}.json"
        )
        result = {
            "dry_run": body.dry_run,
            "target_status": body.target_status,
            "suspected_test_count": len(migrate),
            "backup_path": str(backup_path),
            "sample_ids": [i["id"] for i in backup_items[:20]],
        }
        if body.dry_run or not body.confirm:
            result["applied"] = 0
            result["note"] = "No changes applied. Set confirm=true and dry_run=false to migrate."
            return result
        backup_path.parent.mkdir(parents=True, exist_ok=True)
        backup_path.write_text(
            json.dumps(
                {
                    "migrated_at": stamp,
                    "actor_user_id": user.id,
                    "target_status": body.target_status,
                    "items": backup_items,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        for r in migrate:
            r.approval_status = body.target_status
            # Preserve approved_by/at for audit; status no longer claims educator approval
        await db.commit()
        result["applied"] = len(migrate)
        result["note"] = (
            "Migrated confirmed test approvals. Enable SELF_STUDY_ALLOW_MAP_FIXTURES for fixture use."
        )
        return result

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

    @router.post("/admin/skill-map/repair-foundation-objectives")
    async def admin_repair_foundation_objectives(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
        dry_run: bool = Query(default=True),
    ):
        """Remap MAD-AR-0004→vowels and MAD-AR-0007→word_decoding (fixture). No lesson edits."""
        from app.modules.self_study import foundation_mapping_repair as fmr

        out = await fmr.apply_foundation_mapping_repairs(
            db, admin_user_id=user.id, dry_run=dry_run
        )
        out["educational_report"] = fmr.educational_spec_report()
        if not dry_run:
            await db.commit()
        return out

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
        user: User = Depends(get_current_user),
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
        ss_access.assert_assessment_owner(sess, user)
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

    @router.get("/learners/{learner_id}/today")
    async def learner_today(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Phase 2 Daily Learning: what to study today, why, duration, ordered activities."""
        from datetime import date

        from app.models.self_study_curriculum import SelfStudySchedule

        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        today = date.today()
        rows = (
            await db.execute(
                select(SelfStudySession)
                .where(
                    SelfStudySession.learner_id == learner_id,
                    SelfStudySession.scheduled_on == today,
                    SelfStudySession.status.in_(["upcoming", "in_progress"]),
                )
                .order_by(SelfStudySession.sequence_index, SelfStudySession.id)
            )
        ).scalars().all()
        sched = (
            await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
        ).scalar_one_or_none()
        next_upcoming = (
            await db.execute(
                select(SelfStudySession)
                .where(
                    SelfStudySession.learner_id == learner_id,
                    SelfStudySession.status.in_(["upcoming", "in_progress"]),
                    SelfStudySession.scheduled_on > today,
                )
                .order_by(SelfStudySession.scheduled_on, SelfStudySession.id)
                .limit(1)
            )
        ).scalar_one_or_none()

        def _serialize(s: SelfStudySession) -> dict:
            obj = json.loads(s.objectives_json or "{}")
            cont = json.loads(s.continue_position_json) if s.continue_position_json else None
            lesson_ids = obj.get("lesson_ids") or ([s.lesson_id] if s.lesson_id else [])
            activities = obj.get("activities") or [
                {"lesson_id": lid, "title": (obj.get("titles") or [None])[i] if obj.get("titles") else None}
                for i, lid in enumerate(lesson_ids)
                if lid
            ]
            reasons = obj.get("selection_reasons") or []
            why = obj.get("why") or (reasons[0] if reasons else None) or obj.get("type")
            return {
                "id": s.id,
                "scheduled_on": s.scheduled_on.isoformat(),
                "session_kind": s.session_kind,
                "status": s.status,
                "lesson_id": s.lesson_id,
                "estimated_minutes": obj.get("estimated_minutes")
                or (sched.session_minutes if sched else 20),
                "why": why,
                "why_ar": obj.get("why_ar"),
                "activities": activities,
                "continue_position": cont,
                "start_path": f"/study/lesson/{s.lesson_id}" if s.lesson_id else None,
                "action": "continue" if cont else "start",
            }

        return {
            "date": today.isoformat(),
            "is_study_day": bool(rows),
            "session_minutes": sched.session_minutes if sched else None,
            "study_days": json.loads(sched.study_days_json) if sched and sched.study_days_json else [],
            "today_sessions": [_serialize(s) for s in rows],
            "primary": _serialize(rows[0]) if rows else None,
            "next_session": _serialize(next_upcoming) if next_upcoming and not rows else None,
            "empty_reason": None
            if rows
            else (
                "no_session_today"
                if next_upcoming
                else "no_curriculum_schedule"
            ),
        }

    @router.get("/sessions/{session_id}/runner")
    async def session_runner_state(
        session_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import session_runner as runner

        sess = await db.get(SelfStudySession, session_id)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        learner = await ss_access.require_learner_access(db, user, sess.learner_id)
        payload = await runner.start_or_resume(db, sess, learner)
        await db.commit()
        return payload

    @router.post("/sessions/{session_id}/steps/complete")
    async def complete_session_step(
        session_id: int,
        body: SessionStepBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import session_runner as runner
        from app.modules.self_study import curriculum_engine as _ce

        sess = await db.get(SelfStudySession, session_id)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        learner = await ss_access.require_learner_access(db, user, sess.learner_id)
        result = await runner.complete_step(
            db,
            sess,
            learner,
            step_key=body.step_key,
            activity_score=body.activity_score,
            answers=body.answers,
        )
        if result.get("session_complete"):
            await _ce.complete_session(db, sess, continue_position=result.get("continue_position"))
        await db.commit()
        return result

    @router.post("/sessions/{session_id}/progress")
    async def save_session_progress(
        session_id: int,
        body: SessionProgressBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        sess = await db.get(SelfStudySession, session_id)
        if sess is None:
            raise HTTPException(status_code=404, detail="Session not found")
        await ss_access.require_learner_access(db, user, sess.learner_id)
        sess.continue_position_json = json.dumps(body.continue_position, ensure_ascii=False)
        if body.status in ("upcoming", "in_progress", "completed"):
            if body.status == "completed":
                await cur_eng.complete_session(
                    db, sess, continue_position=body.continue_position, skill_scores=None
                )
            else:
                sess.status = body.status
        elif sess.status == "upcoming":
            sess.status = "in_progress"
        await db.commit()
        return {
            "id": sess.id,
            "status": sess.status,
            "continue_position": json.loads(sess.continue_position_json or "{}"),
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

    # ----- Phase 4: Quran Self Study -----

    class QuranBindBody(BaseModel):
        goal_kind: str = "juz_amma"
        goal_chapter: int | None = None
        goal_juz: int | None = 30
        session_minutes: int = Field(default=15, ge=5, le=120)
        days: list[int] = Field(default_factory=lambda: list(range(7)))
        priors: list[dict] = Field(default_factory=list)
        readiness_answers: dict | None = None

    @router.get("/admin/objective-mapping-audit")
    async def admin_objective_mapping_audit(
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import objective_mapping_audit as oma

        return await oma.audit_objectives(db)

    @router.post("/learners/{learner_id}/quran/bind")
    async def bind_quran_programme(
        learner_id: int,
        body: QuranBindBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id, need_edit_schedule=True)
        link, prog = await qss.ensure_programme_binding(
            db,
            learner,
            goal_kind=body.goal_kind,
            goal_chapter=body.goal_chapter,
            goal_juz=body.goal_juz,
            session_minutes=body.session_minutes,
            days=body.days,
            priors=body.priors,
            readiness_answers=body.readiness_answers,
        )
        await db.commit()
        return {
            "link_id": link.id,
            "quran_programme_id": prog.id,
            "readiness_pathway": link.readiness_pathway,
            "unverified_priors": json.loads(link.unverified_priors_json or "[]"),
            "priors_seeded_as_mastered": False,
        }

    @router.get("/learners/{learner_id}/quran/today")
    async def quran_today(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        out = await qss.build_ss_quran_today(db, learner)
        await db.commit()
        return out

    @router.post("/learners/{learner_id}/quran/attempt")
    async def quran_attempt(
        learner_id: int,
        body: QuranAttemptBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id)
        result = await qss.record_ss_quran_attempt(
            db,
            learner,
            verse_key=body.verse_key,
            phase=body.phase,
            result=body.result,
            self_reported=body.self_reported,
        )
        await db.commit()
        return result

    @router.get("/learners/{learner_id}/quran/weekly-report")
    async def quran_weekly_report(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        return await qss.build_quran_weekly_report(db, learner)

    @router.get("/learners/{learner_id}/daily-summary")
    async def daily_summary(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Phase 5 Complete: separate Arabic + Quran journeys with combined study-time summary."""
        from app.modules.self_study import entitlements as ss_ent
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        ent = await ss_ent.entitlement_summary_for_learner(db, learner_id)
        arabic = None
        quran = None
        total_minutes = 0
        # Reuse today endpoint logic via internal fetch of sessions
        from datetime import date
        from app.models.self_study_curriculum import SelfStudySchedule, SelfStudySession

        today = date.today()
        if ent.get("arabic_access"):
            rows = (
                await db.execute(
                    select(SelfStudySession)
                    .where(
                        SelfStudySession.learner_id == learner_id,
                        SelfStudySession.scheduled_on == today,
                        SelfStudySession.status.in_(["upcoming", "in_progress"]),
                    )
                    .order_by(SelfStudySession.sequence_index)
                )
            ).scalars().all()
            sched = (
                await db.execute(
                    select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id)
                )
            ).scalar_one_or_none()
            arabic_sessions = []
            for s in rows:
                obj = json.loads(s.objectives_json or "{}")
                mins = int(obj.get("estimated_minutes") or (sched.session_minutes if sched else 20) or 20)
                total_minutes += mins
                arabic_sessions.append(
                    {
                        "id": s.id,
                        "session_kind": s.session_kind,
                        "lesson_id": s.lesson_id,
                        "estimated_minutes": mins,
                        "why": obj.get("why") or obj.get("type"),
                    }
                )
            arabic = {"sessions": arabic_sessions, "minutes": sum(x["estimated_minutes"] for x in arabic_sessions)}
        if ent.get("quran_access"):
            try:
                quran = await qss.build_ss_quran_today(db, learner)
                qmins = int((quran.get("programme") or {}).get("session_minutes") or 15)
                if quran.get("bound"):
                    total_minutes += qmins
                    quran = {**quran, "estimated_minutes": qmins}
            except HTTPException:
                quran = {"entitled": False, "bound": False}
        return {
            "learner_id": learner_id,
            "date": today.isoformat(),
            "entitlements": ent,
            "arabic": arabic,
            "quran": quran,
            "combined_study_minutes": total_minutes,
        }

    @router.get("/learners/{learner_id}/home-progress")
    async def learner_home_progress(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Student progress for the phone: real placement, sessions, and Quran evidence. No sample scores."""
        from datetime import date, timedelta

        from app.modules.self_study import entitlements as ss_ent
        from app.modules.self_study import parent_guide as pguide
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        report = await pguide.build_weekly_report(db, learner)
        ent = await ss_ent.entitlement_summary_for_learner(db, learner_id)
        profile: dict = {}
        if learner.profile_json:
            try:
                loaded = json.loads(learner.profile_json)
                profile = loaded if isinstance(loaded, dict) else {}
            except json.JSONDecodeError:
                profile = {}
        result = profile.get("placement_result") if isinstance(profile.get("placement_result"), dict) else {}
        level = result.get("recommended_starting_level")
        level_label = None
        if isinstance(level, dict):
            level_label = level.get("code") or level.get("label") or level.get("name")
        elif isinstance(level, str) and level.strip():
            level_label = level.strip()

        skills: list[dict] = []
        weak: list[str] = []
        seen: set[str] = set()
        for bucket, is_weak in (
            (result.get("demonstrated_skills") or [], False),
            (result.get("areas_requiring_improvement") or [], True),
        ):
            if not isinstance(bucket, list):
                continue
            for row in bucket:
                if not isinstance(row, dict) or not row.get("skill"):
                    continue
                key = str(row["skill"])
                label = str(row.get("label") or key).replace("_", " ")
                total = row.get("total")
                correct = row.get("correct")
                if key not in seen and isinstance(total, int) and total > 0 and isinstance(correct, (int, float)):
                    seen.add(key)
                    skills.append({"key": key, "label": label, "pct": max(0, min(100, round(100 * float(correct) / total)))})
                if is_weak and label not in weak:
                    weak.append(label)

        today = date.today()
        done_rows = (
            await db.execute(
                select(SelfStudySession.scheduled_on).where(
                    SelfStudySession.learner_id == learner_id,
                    SelfStudySession.status == "completed",
                    SelfStudySession.scheduled_on >= today - timedelta(days=21),
                    SelfStudySession.scheduled_on <= today,
                )
            )
        ).scalars().all()
        done_days = set(done_rows)
        cursor = today if today in done_days else today - timedelta(days=1)
        streak = 0
        while cursor in done_days:
            streak += 1
            cursor -= timedelta(days=1)

        attendance = report.get("attendance") or {}
        upcoming = report.get("upcoming_review") or {}
        quran_block = None
        if ent.get("quran_access"):
            try:
                q_report = await qss.build_quran_weekly_report(db, learner)
                totals = q_report.get("totals") or {}
                today_q = await qss.build_ss_quran_today(db, learner)
                programme = (today_q.get("programme") or {}) if today_q.get("bound") else {}
                today_payload = today_q.get("today") or {}
                recent_rows = today_payload.get("sabqi") or today_payload.get("manzil") or []
                recent = recent_rows[0] if recent_rows else ""
                chapter = programme.get("goal_chapter")
                quran_block = {
                    "practised": int(totals.get("verses_tracked") or 0),
                    "self_reported": int(totals.get("unverified_or_baseline") or 0),
                    "verified": int(totals.get("verified") or 0),
                    "surah": f"Surah {chapter}" if chapter else "Quran",
                    "target_verses": int(programme.get("target_ayahs") or totals.get("verses_tracked") or 0),
                    "recent": str(recent or ""),
                }
            except HTTPException:
                quran_block = None
        return {
            "done": int(attendance.get("completed") or 0),
            "total": int(attendance.get("lesson_sessions_in_period") or 0),
            "streak_days": streak,
            "minutes_measured": False,
            "skills": skills,
            "weak_skills": weak[:4],
            "placement_level": level_label,
            "placement_note": "Placement recorded" if level_label else None,
            "monthly_done": False,
            "monthly_note": (
                f"{str(upcoming.get('session_kind') or 'review').replace('_', ' ')} · {upcoming.get('scheduled_on')}"
                if upcoming.get("scheduled_on")
                else None
            ),
            "quran": quran_block,
        }

    @router.post("/admin/quran/d6-demote-unverified-priors")
    async def admin_d6_demote(
        dry_run: bool = Query(default=True),
        confirm: bool = Query(default=False),
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import quran_self_study as qss

        result = await qss.demote_ss_auto_mastered_priors(db, dry_run=dry_run or not confirm)
        if not dry_run and confirm:
            await db.commit()
        return result

    # ----- Phase 5: framework version admin -----

    class FrameworkBody(BaseModel):
        product: str = Field(pattern="^(arabic|quran)$")
        version: str
        payload: dict
        notes: str | None = None
        publish: bool = False

    @router.get("/admin/framework-versions")
    async def list_framework_versions(
        product: str | None = None,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from app.models.self_study_curriculum import SelfStudyFrameworkVersion

        stmt = select(SelfStudyFrameworkVersion).order_by(SelfStudyFrameworkVersion.id.desc())
        if product:
            stmt = stmt.where(SelfStudyFrameworkVersion.product == product)
        rows = (await db.execute(stmt.limit(100))).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "product": r.product,
                    "version": r.version,
                    "status": r.status,
                    "notes": r.notes,
                    "published_at": r.published_at.isoformat() if r.published_at else None,
                    "published_by_user_id": r.published_by_user_id,
                }
                for r in rows
            ]
        }

    @router.post("/admin/framework-versions")
    async def save_framework_version(
        body: FrameworkBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from datetime import datetime, timezone

        from app.models.self_study_curriculum import SelfStudyFrameworkVersion
        from app.modules.self_study import framework_policy as fpolicy

        errors = fpolicy.validate_policy_payload(body.product, body.payload)
        if body.publish and errors:
            raise HTTPException(status_code=400, detail={"code": "policy_validation_failed", "errors": errors})
        if body.publish:
            published = (
                await db.execute(
                    select(SelfStudyFrameworkVersion).where(
                        SelfStudyFrameworkVersion.product == body.product,
                        SelfStudyFrameworkVersion.status == "published",
                    )
                )
            ).scalars().all()
            for p in published:
                p.status = "retired"
        row = SelfStudyFrameworkVersion(
            product=body.product,
            version=body.version,
            status="published" if body.publish else "draft",
            payload_json=json.dumps(body.payload, ensure_ascii=False),
            notes=body.notes,
            published_by_user_id=user.id if body.publish else None,
            published_at=datetime.now(timezone.utc) if body.publish else None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        if body.publish:
            fpolicy.clear_cache(body.product)
        return {
            "id": row.id,
            "status": row.status,
            "version": row.version,
            "validation_errors": errors,
            "controls_engine": body.publish,
        }

    @router.post("/admin/framework-versions/{version_id}/rollback")
    async def rollback_framework_version(
        version_id: int,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from datetime import datetime, timezone

        from app.models.self_study_curriculum import SelfStudyFrameworkVersion
        from app.modules.self_study import framework_policy as fpolicy

        row = await db.get(SelfStudyFrameworkVersion, version_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Framework version not found")
        try:
            payload = json.loads(row.payload_json or "{}")
        except json.JSONDecodeError:
            payload = {}
        errors = fpolicy.validate_policy_payload(row.product, payload if isinstance(payload, dict) else {})
        if errors:
            raise HTTPException(status_code=400, detail={"code": "policy_validation_failed", "errors": errors})
        published = (
            await db.execute(
                select(SelfStudyFrameworkVersion).where(
                    SelfStudyFrameworkVersion.product == row.product,
                    SelfStudyFrameworkVersion.status == "published",
                )
            )
        ).scalars().all()
        for p in published:
            p.status = "retired"
        row.status = "published"
        row.published_by_user_id = user.id
        row.published_at = datetime.now(timezone.utc)
        await db.commit()
        fpolicy.clear_cache(row.product)
        return {
            "id": row.id,
            "status": row.status,
            "product": row.product,
            "version": row.version,
            "controls_engine": True,
        }

    @router.get("/admin/framework-policy/active")
    async def active_framework_policy(
        product: str = Query(default="arabic"),
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import framework_policy as fpolicy

        return await fpolicy.load_published(db, product)
