"""Interactive Learning System API (`/modules/study`)."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.study import (
    StudyActivity,
    StudyAttempt,
    StudyContentIndex,
    StudyCurriculumEntry,
    StudyGenerationJob,
    StudyGenerationJobStep,
    StudyLesson,
    StudyLessonVersion,
    StudyMediaAsset,
    StudyProgress,
    StudyProviderUsage,
)
from app.modules.registry import ModuleSpec, register_module
from app.modules.study.access import (
    paid_generation_on,
    require_paid_generation,
    require_study_access,
    require_study_admin,
    school_surfaces_on,
    study_allowlist,
    study_module_on,
    user_on_study_allowlist,
)
from app.modules.study.duplicates import duplicate_engine_status, find_duplicates, index_content
from app.modules.study.embeddings import embedding_status
from app.modules.study.generation import (
    WizardPayload,
    build_prompt_previews,
    estimate_wizard_cost,
)
from app.modules.study import providers as provider_clients

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "study"
_H5P_ROOT = _UPLOAD_ROOT / "h5p"
_IMAGE_ROOT = _UPLOAD_ROOT / "images"

AGE_BANDS = ("4-6", "7-9", "10-12", "13-16")
CATEGORIES = (
    "الحروف والكتابة",
    "القصص وفهم المقروء",
    "المفردات",
    "الاستماع والمحادثة",
    "النحو والإعراب",
    "الصرف",
    "الإملاء",
    "التعبير والبلاغة",
    "الألعاب والمراجعة",
)


def _slugify(text: str) -> str:
    s = re.sub(r"[^\w\s-]", "", text, flags=re.UNICODE).strip().lower()
    s = re.sub(r"[-\s]+", "-", s)
    return (s or "lesson")[:80]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _mask_secret(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip()
    if len(v) <= 8:
        return "••••••••"
    return f"{v[:4]}…{v[-4:]}"


class CurriculumIn(BaseModel):
    lesson_code: str | None = None
    title: str = Field(min_length=1, max_length=300)
    title_ar: str | None = None
    age_band: str
    proficiency: str | None = None
    category: str
    topic: str | None = None
    objectives: str | None = None
    sequence: int = 0


class CurriculumStatusIn(BaseModel):
    status: Literal["draft", "approved", "rejected"]


class LessonIn(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    age_band: str
    category: str
    curriculum_entry_id: int | None = None
    objectives: str | None = None
    pages: list[dict[str, Any]] = Field(default_factory=list)
    cover_url: str | None = None


class LessonStatusIn(BaseModel):
    status: Literal["draft", "review", "approved", "published", "archived"]
    change_note: str | None = None


class ActivityIn(BaseModel):
    title: str
    activity_type: str
    engine: Literal["h5p", "custom"] = "custom"
    payload: dict[str, Any] = Field(default_factory=dict)
    h5p_package_path: str | None = None
    max_score: int = 100
    sequence: int = 0
    lesson_version: int | None = None


class DuplicateCheckIn(BaseModel):
    text: str = Field(min_length=1)
    source_type: str | None = None
    exclude_source_id: str | None = None


class AttemptIn(BaseModel):
    lesson_id: int
    activity_id: int | None = None
    lesson_version: int = 1
    score: int | None = None
    max_score: int | None = None
    passed: bool | None = None
    xapi: dict[str, Any] | None = None
    result: dict[str, Any] | None = None


class ProgressIn(BaseModel):
    lesson_id: int
    lesson_version: int = 1
    percent: int = Field(ge=0, le=100)
    completed: bool = False
    resume: dict[str, Any] | None = None


class ProviderSettingsIn(BaseModel):
    deepseek_api_key: str | None = None
    deepseek_model: str | None = None
    deepseek_timeout_seconds: int | None = None
    deepseek_max_retries: int | None = None
    recraft_api_key: str | None = None
    recraft_model: str | None = None
    recraft_timeout_seconds: int | None = None
    generation_budget_usd: float | None = None
    duplicate_similarity_threshold: float | None = None


class JobEnqueueIn(BaseModel):
    kind: Literal["lesson", "curriculum_plan", "images"] = "lesson"
    curriculum_entry_id: int | None = None
    lesson_id: int | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class JobEstimateIn(BaseModel):
    curriculum_entry_id: int | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class JobRetryStepIn(BaseModel):
    step_key: str = Field(min_length=1, max_length=64)


def register(router: APIRouter) -> None:
    @router.get("/status")
    async def study_status(user: User = Depends(require_study_access)) -> dict:
        return {
            "module_enabled": study_module_on(),
            "paid_generation_enabled": paid_generation_on(),
            "school_surfaces_enabled": school_surfaces_on(),
            "allowlisted": user_on_study_allowlist(user),
            "allowlist_size": len(study_allowlist()),
            "is_platform_admin": user.global_role == GlobalRole.platform_admin,
            "categories": list(CATEGORIES),
            "age_bands": list(AGE_BANDS),
            "deepseek_key_configured": bool(settings.study_deepseek_api_key),
            "recraft_key_configured": bool(settings.study_recraft_api_key),
            "deepseek_model": settings.study_deepseek_model,
            "recraft_model": settings.study_recraft_model,
            "budget_usd": settings.study_generation_budget_usd,
            "duplicate_threshold": settings.study_duplicate_similarity_threshold,
            "embeddings": embedding_status(),
            "duplicates": duplicate_engine_status(),
            "h5p_samples": [
                "/h5p-content/sample-true-false",
                "/h5p-content/sample-blanks",
                "/h5p-content/sample-drag-text",
                "/h5p-content/sample-matching",
            ],
        }

    @router.get("/meta/public-flag")
    async def public_flag() -> dict:
        """Hub nav probe — no secrets. Does not grant access."""
        return {
            "module_enabled": study_module_on(),
            "school_surfaces_enabled": school_surfaces_on(),
        }

    # ---------- Curriculum ----------
    @router.get("/curriculum")
    async def list_curriculum(
        age_band: str | None = None,
        status: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        stmt = select(StudyCurriculumEntry).order_by(
            StudyCurriculumEntry.age_band, StudyCurriculumEntry.sequence, StudyCurriculumEntry.id
        )
        if age_band:
            stmt = stmt.where(StudyCurriculumEntry.age_band == age_band)
        if status:
            stmt = stmt.where(StudyCurriculumEntry.status == status)
        rows = (await db.execute(stmt)).scalars().all()
        return [_curriculum_out(r) for r in rows]

    @router.post("/curriculum")
    async def create_curriculum(
        body: CurriculumIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        if body.age_band not in AGE_BANDS:
            raise HTTPException(status_code=400, detail="Invalid age_band")
        code = (body.lesson_code or f"AR-{body.age_band}-{uuid.uuid4().hex[:8]}").strip()
        row = StudyCurriculumEntry(
            lesson_code=code,
            title=body.title.strip(),
            title_ar=(body.title_ar or body.title).strip(),
            age_band=body.age_band,
            proficiency=body.proficiency,
            category=body.category,
            topic=body.topic,
            objectives=body.objectives,
            sequence=body.sequence,
            status="draft",
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.flush()
        await index_content(
            db,
            source_type="curriculum",
            source_id=str(row.id),
            field_name="title",
            text=f"{row.title}\n{row.objectives or ''}\n{row.topic or ''}",
        )
        await db.commit()
        await db.refresh(row)
        return _curriculum_out(row)

    @router.patch("/curriculum/{entry_id}")
    async def patch_curriculum(
        entry_id: int,
        body: CurriculumIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = await db.get(StudyCurriculumEntry, entry_id)
        if not row:
            raise HTTPException(status_code=404, detail="Curriculum entry not found")
        row.title = body.title.strip()
        row.title_ar = (body.title_ar or body.title).strip()
        row.age_band = body.age_band
        row.proficiency = body.proficiency
        row.category = body.category
        row.topic = body.topic
        row.objectives = body.objectives
        row.sequence = body.sequence
        await index_content(
            db,
            source_type="curriculum",
            source_id=str(row.id),
            field_name="title",
            text=f"{row.title}\n{row.objectives or ''}\n{row.topic or ''}",
        )
        await db.commit()
        return _curriculum_out(row)

    @router.post("/curriculum/{entry_id}/status")
    async def curriculum_status(
        entry_id: int,
        body: CurriculumStatusIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = await db.get(StudyCurriculumEntry, entry_id)
        if not row:
            raise HTTPException(status_code=404, detail="Curriculum entry not found")
        row.status = body.status
        if body.status == "approved":
            row.approved_by_user_id = user.id
            row.approved_at = _now()
        await db.commit()
        return _curriculum_out(row)

    # ---------- Lessons ----------
    @router.get("/lessons")
    async def list_lessons(
        status: str | None = None,
        age_band: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> list[dict]:
        stmt = select(StudyLesson).order_by(StudyLesson.updated_at.desc())
        if status:
            stmt = stmt.where(StudyLesson.status == status)
        if age_band:
            stmt = stmt.where(StudyLesson.age_band == age_band)
        # Non-admin testers only see published unless admin studio
        if user.global_role != GlobalRole.platform_admin and not school_surfaces_on():
            # allowlisted testers can still see all for studio QA
            pass
        rows = (await db.execute(stmt.limit(200))).scalars().all()
        return [_lesson_out(r) for r in rows]

    @router.post("/lessons")
    async def create_lesson(
        body: LessonIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        if body.curriculum_entry_id:
            ce = await db.get(StudyCurriculumEntry, body.curriculum_entry_id)
            if not ce:
                raise HTTPException(status_code=400, detail="Curriculum entry not found")
            if ce.status != "approved":
                raise HTTPException(status_code=400, detail="Lessons may only be created from approved curriculum entries")

        dups = await find_duplicates(db, text=body.title, source_type="lesson")
        if any(d["fingerprint_match"] or d["similarity"] >= settings.study_duplicate_similarity_threshold for d in dups):
            raise HTTPException(
                status_code=409,
                detail={"message": "Possible duplicate lesson content", "matches": dups[:5]},
            )

        slug_base = _slugify(body.title)
        slug = slug_base
        i = 1
        while (await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))).scalar_one_or_none():
            i += 1
            slug = f"{slug_base}-{i}"

        lesson = StudyLesson(
            curriculum_entry_id=body.curriculum_entry_id,
            slug=slug,
            title=body.title.strip(),
            age_band=body.age_band,
            category=body.category,
            status="draft",
            current_version=1,
            cover_url=body.cover_url,
            created_by_user_id=user.id,
        )
        db.add(lesson)
        await db.flush()
        content = {"pages": body.pages, "schemaVersion": "madrasti-study-1"}
        ver = StudyLessonVersion(
            lesson_id=lesson.id,
            version=1,
            status="draft",
            content_json=json.dumps(content, ensure_ascii=False),
            objectives=body.objectives,
            created_by_user_id=user.id,
        )
        db.add(ver)
        await index_content(
            db,
            source_type="lesson",
            source_id=str(lesson.id),
            field_name="title",
            text=f"{lesson.title}\n{body.objectives or ''}",
        )
        await db.commit()
        await db.refresh(lesson)
        return _lesson_out(lesson)

    @router.get("/lessons/{lesson_id}")
    async def get_lesson(
        lesson_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == lesson.current_version,
                )
            )
        ).scalar_one_or_none()
        acts = (
            await db.execute(
                select(StudyActivity)
                .where(StudyActivity.lesson_id == lesson.id)
                .order_by(StudyActivity.sequence, StudyActivity.id)
            )
        ).scalars().all()
        out = _lesson_out(lesson)
        out["version"] = _version_out(ver) if ver else None
        out["activities"] = [_activity_out(a) for a in acts]
        return out

    @router.get("/lessons/by-slug/{slug}")
    async def get_lesson_by_slug(
        slug: str,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        lesson = (await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))).scalar_one_or_none()
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        return await get_lesson(lesson.id, db, user)  # type: ignore[misc]

    @router.post("/lessons/{lesson_id}/status")
    async def lesson_status(
        lesson_id: int,
        body: LessonStatusIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        if body.status == "published" and lesson.status not in ("approved", "published"):
            raise HTTPException(status_code=400, detail="Human approval required before publishing")
        lesson.status = body.status
        if body.status == "published":
            lesson.published_at = _now()
        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == lesson.current_version,
                )
            )
        ).scalar_one_or_none()
        if ver:
            ver.status = body.status
            if body.change_note:
                ver.change_note = body.change_note
        await db.commit()
        return _lesson_out(lesson)

    @router.post("/lessons/{lesson_id}/new-version")
    async def new_lesson_version(
        lesson_id: int,
        body: LessonIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        new_v = lesson.current_version + 1
        content = {"pages": body.pages, "schemaVersion": "madrasti-study-1"}
        ver = StudyLessonVersion(
            lesson_id=lesson.id,
            version=new_v,
            status="draft",
            content_json=json.dumps(content, ensure_ascii=False),
            objectives=body.objectives,
            change_note="Edited content — new version",
            created_by_user_id=user.id,
        )
        db.add(ver)
        lesson.current_version = new_v
        lesson.title = body.title.strip()
        lesson.status = "draft"
        await db.commit()
        return await get_lesson(lesson.id, db, user)  # type: ignore[misc]

    @router.post("/lessons/{lesson_id}/activities")
    async def add_activity(
        lesson_id: int,
        body: ActivityIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        act = StudyActivity(
            lesson_id=lesson.id,
            lesson_version=body.lesson_version or lesson.current_version,
            activity_type=body.activity_type,
            title=body.title,
            engine=body.engine,
            payload_json=json.dumps(body.payload, ensure_ascii=False),
            h5p_package_path=body.h5p_package_path,
            max_score=body.max_score,
            sequence=body.sequence,
        )
        db.add(act)
        await db.flush()
        await index_content(
            db,
            source_type="activity",
            source_id=str(act.id),
            field_name="title",
            text=f"{body.title}\n{json.dumps(body.payload, ensure_ascii=False)[:2000]}",
        )
        await db.commit()
        await db.refresh(act)
        return _activity_out(act)

    # ---------- Duplicates ----------
    @router.post("/duplicates/check")
    async def duplicates_check(
        body: DuplicateCheckIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        hits = await find_duplicates(
            db,
            text=body.text,
            source_type=body.source_type,
            exclude_source_id=body.exclude_source_id,
        )
        return {
            "query": body.text[:300],
            "threshold": settings.study_duplicate_similarity_threshold,
            "matches": hits,
            "has_duplicates": len(hits) > 0,
        }

    # ---------- Providers ----------
    @router.get("/providers/settings")
    async def providers_settings(user: User = Depends(require_study_admin)) -> dict:
        return {
            "deepseek": {
                "api_key_masked": _mask_secret(settings.study_deepseek_api_key),
                "base_url": settings.study_deepseek_base_url,
                "model": settings.study_deepseek_model,
                "timeout_seconds": settings.study_deepseek_timeout_seconds,
                "max_retries": settings.study_deepseek_max_retries,
                "configured": bool(settings.study_deepseek_api_key),
            },
            "recraft": {
                "api_key_masked": _mask_secret(settings.study_recraft_api_key),
                "base_url": settings.study_recraft_base_url,
                "model": settings.study_recraft_model,
                "timeout_seconds": settings.study_recraft_timeout_seconds,
                "configured": bool(settings.study_recraft_api_key),
            },
            "paid_generation_enabled": paid_generation_on(),
            "generation_budget_usd": settings.study_generation_budget_usd,
            "duplicate_similarity_threshold": settings.study_duplicate_similarity_threshold,
        }

    @router.post("/providers/settings")
    async def save_providers_settings(
        body: ProviderSettingsIn,
        user: User = Depends(require_study_admin),
    ) -> dict:
        # Persist via process env override is insufficient across restarts — write to .env.study.local
        # and update in-memory settings for this process.
        updates: dict[str, str] = {}
        if body.deepseek_api_key is not None:
            settings.study_deepseek_api_key = body.deepseek_api_key.strip() or None
            updates["STUDY_DEEPSEEK_API_KEY"] = body.deepseek_api_key.strip()
        if body.deepseek_model:
            settings.study_deepseek_model = body.deepseek_model.strip()
            updates["STUDY_DEEPSEEK_MODEL"] = settings.study_deepseek_model
        if body.deepseek_timeout_seconds is not None:
            settings.study_deepseek_timeout_seconds = body.deepseek_timeout_seconds
            updates["STUDY_DEEPSEEK_TIMEOUT_SECONDS"] = str(body.deepseek_timeout_seconds)
        if body.deepseek_max_retries is not None:
            settings.study_deepseek_max_retries = body.deepseek_max_retries
            updates["STUDY_DEEPSEEK_MAX_RETRIES"] = str(body.deepseek_max_retries)
        if body.recraft_api_key is not None:
            settings.study_recraft_api_key = body.recraft_api_key.strip() or None
            updates["STUDY_RECRAFT_API_KEY"] = body.recraft_api_key.strip()
        if body.recraft_model:
            settings.study_recraft_model = body.recraft_model.strip()
            updates["STUDY_RECRAFT_MODEL"] = settings.study_recraft_model
        if body.recraft_timeout_seconds is not None:
            settings.study_recraft_timeout_seconds = body.recraft_timeout_seconds
            updates["STUDY_RECRAFT_TIMEOUT_SECONDS"] = str(body.recraft_timeout_seconds)
        if body.generation_budget_usd is not None:
            settings.study_generation_budget_usd = float(body.generation_budget_usd)
            updates["STUDY_GENERATION_BUDGET_USD"] = str(body.generation_budget_usd)
        if body.duplicate_similarity_threshold is not None:
            settings.study_duplicate_similarity_threshold = float(body.duplicate_similarity_threshold)
            updates["STUDY_DUPLICATE_SIMILARITY_THRESHOLD"] = str(body.duplicate_similarity_threshold)
        _persist_env_updates(updates)
        return await providers_settings(user)

    @router.post("/providers/deepseek/test")
    async def test_deepseek(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.deepseek_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.post("/providers/recraft/test")
    async def test_recraft(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.recraft_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.get("/providers/usage")
    async def providers_usage(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        rows = (
            await db.execute(select(StudyProviderUsage).order_by(StudyProviderUsage.id.desc()).limit(100))
        ).scalars().all()
        total = (
            await db.execute(select(func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0)))
        ).scalar() or 0
        return {
            "total_cost_usd": float(total),
            "budget_usd": settings.study_generation_budget_usd,
            "rows": [
                {
                    "id": r.id,
                    "provider": r.provider,
                    "operation": r.operation,
                    "model": r.model,
                    "tokens_in": r.tokens_in,
                    "tokens_out": r.tokens_out,
                    "images": r.images,
                    "cost_usd": float(r.cost_usd or 0),
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ],
        }

    # ---------- Generation jobs (paid gate) ----------
    @router.get("/jobs")
    async def list_jobs(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        rows = (
            await db.execute(select(StudyGenerationJob).order_by(StudyGenerationJob.id.desc()).limit(100))
        ).scalars().all()
        return [_job_out(j) for j in rows]

    @router.post("/jobs/estimate")
    async def estimate_job(
        body: JobEstimateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        try:
            wizard = WizardPayload.model_validate(body.payload or {})
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid wizard payload: {e}") from e
        curriculum: dict[str, Any] = {}
        if body.curriculum_entry_id is not None:
            entry = await db.get(StudyCurriculumEntry, body.curriculum_entry_id)
            if not entry:
                raise HTTPException(status_code=404, detail="Curriculum entry not found")
            curriculum = {
                "id": entry.id,
                "title": entry.title,
                "age_band": entry.age_band,
                "category": entry.category,
                "objectives": entry.objectives,
                "topic": entry.topic,
                "status": entry.status,
            }
        estimate = estimate_wizard_cost(wizard)
        spent = (
            await db.execute(select(func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0)))
        ).scalar() or 0
        return {
            "estimate": estimate,
            "prompts": build_prompt_previews(curriculum=curriculum, wizard=wizard),
            "budget_usd": settings.study_generation_budget_usd,
            "spent_usd": float(spent),
            "remaining_usd": max(0.0, float(settings.study_generation_budget_usd or 0) - float(spent)),
            "paid_generation_enabled": paid_generation_on(),
        }

    @router.get("/jobs/{job_id}")
    async def get_job(
        job_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        job = await db.get(StudyGenerationJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        steps = (
            await db.execute(
                select(StudyGenerationJobStep)
                .where(StudyGenerationJobStep.job_id == job.id)
                .order_by(StudyGenerationJobStep.id)
            )
        ).scalars().all()
        out = _job_out(job)
        out["steps"] = [
            {
                "id": s.id,
                "step_key": s.step_key,
                "status": s.status,
                "attempt": s.attempt,
                "log_text": s.log_text,
                "result_json": s.result_json,
            }
            for s in steps
        ]
        out["result_json"] = job.result_json
        out["payload_json"] = job.payload_json
        return out

    @router.post("/jobs")
    async def enqueue_job(
        body: JobEnqueueIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_paid_generation),
    ) -> dict:
        if not settings.study_deepseek_api_key:
            raise HTTPException(status_code=400, detail="DeepSeek API key is not configured")
        if float(settings.study_generation_budget_usd or 0) <= 0:
            raise HTTPException(
                status_code=400,
                detail="Generation budget is $0 — set STUDY_GENERATION_BUDGET_USD before enqueue",
            )
        try:
            wizard = WizardPayload.model_validate(body.payload or {})
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid wizard payload: {e}") from e
        if not wizard.budget_approved:
            raise HTTPException(status_code=400, detail="Budget approval required before paid generation")
        estimate = estimate_wizard_cost(wizard)
        spent = (
            await db.execute(select(func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0)))
        ).scalar() or 0
        if float(spent) + float(estimate["total_usd"]) > float(settings.study_generation_budget_usd):
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Estimated cost ${estimate['total_usd']:.4f} would exceed remaining budget "
                    f"(spent=${float(spent):.4f}, budget=${settings.study_generation_budget_usd})"
                ),
            )
        if body.curriculum_entry_id is not None:
            entry = await db.get(StudyCurriculumEntry, body.curriculum_entry_id)
            if not entry:
                raise HTTPException(status_code=404, detail="Curriculum entry not found")
            if entry.status != "approved":
                raise HTTPException(status_code=400, detail="Curriculum entry must be approved before generation")
        elif body.kind == "lesson" and not body.lesson_id:
            raise HTTPException(
                status_code=400,
                detail="lesson jobs require curriculum_entry_id (approved) or an existing lesson_id",
            )
        payload = wizard.model_dump()
        payload["estimated_cost_usd"] = estimate["total_usd"]
        job = StudyGenerationJob(
            job_uid=uuid.uuid4().hex,
            kind=body.kind,
            status="queued",
            curriculum_entry_id=body.curriculum_entry_id,
            lesson_id=body.lesson_id,
            payload_json=json.dumps(payload, ensure_ascii=False),
            created_by_user_id=user.id,
        )
        db.add(job)
        await db.flush()
        for step in ("plan", "content", "activities", "images", "validate"):
            db.add(StudyGenerationJobStep(job_id=job.id, step_key=step, status="queued"))
        await db.commit()
        await db.refresh(job)
        out = _job_out(job)
        out["estimate"] = estimate
        return out

    @router.post("/jobs/{job_id}/retry-step")
    async def retry_job_step(
        job_id: int,
        body: JobRetryStepIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_paid_generation),
    ) -> dict:
        job = await db.get(StudyGenerationJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if job.status not in ("failed", "completed", "cancelled", "paused"):
            raise HTTPException(status_code=400, detail=f"Cannot retry step while job is {job.status}")
        steps = (
            await db.execute(
                select(StudyGenerationJobStep)
                .where(StudyGenerationJobStep.job_id == job.id)
                .order_by(StudyGenerationJobStep.id)
            )
        ).scalars().all()
        keys = [s.step_key for s in steps]
        if body.step_key not in keys:
            raise HTTPException(status_code=404, detail=f"Unknown step {body.step_key}")
        start = keys.index(body.step_key)
        for s in steps[start:]:
            s.status = "queued"
            s.log_text = None
            s.result_json = None
        job.status = "queued"
        job.error_message = None
        job.finished_at = None
        job.progress_pct = int((start / max(len(steps), 1)) * 100)
        await db.commit()
        await db.refresh(job)
        out = _job_out(job)
        out["steps"] = [
            {
                "id": s.id,
                "step_key": s.step_key,
                "status": s.status,
                "attempt": s.attempt,
                "log_text": s.log_text,
                "result_json": s.result_json,
            }
            for s in steps
        ]
        return out

    @router.post("/jobs/{job_id}/{action}")
    async def job_action(
        job_id: int,
        action: Literal["pause", "resume", "cancel", "retry"],
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        job = await db.get(StudyGenerationJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if action == "pause" and job.status == "running":
            job.status = "paused"
        elif action == "resume" and job.status == "paused":
            if not paid_generation_on():
                raise HTTPException(status_code=403, detail="Paid generation disabled")
            job.status = "queued"
        elif action == "cancel":
            job.status = "cancelled"
            job.finished_at = _now()
        elif action == "retry" and job.status in ("failed", "cancelled"):
            if not paid_generation_on():
                raise HTTPException(status_code=403, detail="Paid generation disabled")
            job.status = "queued"
            job.error_message = None
            job.finished_at = None
            job.progress_pct = 0
            steps = (
                await db.execute(
                    select(StudyGenerationJobStep).where(StudyGenerationJobStep.job_id == job.id)
                )
            ).scalars().all()
            for s in steps:
                s.status = "queued"
                s.log_text = None
                s.result_json = None
        else:
            raise HTTPException(status_code=400, detail=f"Cannot {action} job in status {job.status}")
        await db.commit()
        return _job_out(job)

    # ---------- Media / H5P upload ----------
    @router.post("/media/upload")
    async def upload_media(
        file: UploadFile = File(...),
        kind: str = Query("image"),
        title: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        _IMAGE_ROOT.mkdir(parents=True, exist_ok=True)
        raw_name = file.filename or "upload.bin"
        ext = Path(raw_name).suffix.lower() or ".bin"
        fname = f"{uuid.uuid4().hex}{ext}"
        dest = _IMAGE_ROOT / fname
        content = await file.read()
        dest.write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/study/images/{fname}"
        asset = StudyMediaAsset(
            kind=kind,
            title=title or raw_name,
            file_path=str(dest),
            public_url=url,
            mime_type=file.content_type,
            created_by_user_id=user.id,
        )
        db.add(asset)
        await db.commit()
        await db.refresh(asset)
        return {
            "id": asset.id,
            "url": asset.public_url,
            "kind": asset.kind,
            "title": asset.title,
        }

    @router.post("/h5p/upload")
    async def upload_h5p(
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        import zipfile
        import io

        _H5P_ROOT.mkdir(parents=True, exist_ok=True)
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Empty file")
        pkg_id = uuid.uuid4().hex[:12]
        dest_dir = _H5P_ROOT / pkg_id
        dest_dir.mkdir(parents=True, exist_ok=True)
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as zf:
                zf.extractall(dest_dir)
        except zipfile.BadZipFile as e:
            raise HTTPException(status_code=400, detail=f"Invalid H5P/zip package: {e}") from e
        h5p_json = dest_dir / "h5p.json"
        if not h5p_json.exists():
            raise HTTPException(status_code=400, detail="Package missing h5p.json")
        meta = json.loads(h5p_json.read_text(encoding="utf-8"))
        public_path = f"/uploads/study/h5p/{pkg_id}"
        asset = StudyMediaAsset(
            kind="h5p",
            title=meta.get("title") or file.filename,
            file_path=str(dest_dir),
            public_url=f"{settings.api_public_url.rstrip('/')}{public_path}",
            mime_type="application/zip",
            created_by_user_id=user.id,
        )
        db.add(asset)
        await db.commit()
        await db.refresh(asset)
        return {
            "id": asset.id,
            "package_id": pkg_id,
            "title": asset.title,
            "h5p_json_path": public_path,
            "url": asset.public_url,
            "mainLibrary": meta.get("mainLibrary"),
        }

    @router.get("/h5p/packages")
    async def list_h5p_packages(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        rows = (
            await db.execute(
                select(StudyMediaAsset).where(StudyMediaAsset.kind == "h5p").order_by(StudyMediaAsset.id.desc())
            )
        ).scalars().all()
        return [
            {"id": r.id, "title": r.title, "url": r.public_url, "path": r.file_path}
            for r in rows
        ]

    @router.get("/h5p/demo-lesson")
    async def ensure_h5p_demo_lesson(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Ensure a durable lesson row exists for H5P lab result capture."""
        slug = "h5p-lab-demo"
        lesson = (await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))).scalar_one_or_none()
        if not lesson:
            lesson = StudyLesson(
                slug=slug,
                title="مختبر H5P",
                age_band="7-9",
                category="الألعاب والمراجعة",
                status="published",
                current_version=1,
                created_by_user_id=user.id,
            )
            db.add(lesson)
            await db.flush()
            db.add(
                StudyLessonVersion(
                    lesson_id=lesson.id,
                    version=1,
                    status="published",
                    content_json=json.dumps(
                        {
                            "pages": [{"id": "p1", "text": "جرّب عينات H5P المضمّنة."}],
                            "schemaVersion": "madrasti-study-1",
                        },
                        ensure_ascii=False,
                    ),
                    objectives="التحقق من تشغيل H5P وحفظ النتائج",
                    created_by_user_id=user.id,
                )
            )
            await db.commit()
            await db.refresh(lesson)
        return {
            "id": lesson.id,
            "slug": lesson.slug,
            "samples": [
                "/h5p-content/sample-true-false",
                "/h5p-content/sample-blanks",
                "/h5p-content/sample-drag-text",
                "/h5p-content/sample-matching",
            ],
        }

    # ---------- Progress / attempts ----------
    @router.post("/attempts")
    async def save_attempt(
        body: AttemptIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        lesson = await db.get(StudyLesson, body.lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        row = StudyAttempt(
            user_id=user.id,
            lesson_id=body.lesson_id,
            activity_id=body.activity_id,
            lesson_version=body.lesson_version,
            score=body.score,
            max_score=body.max_score,
            passed=body.passed,
            xapi_json=json.dumps(body.xapi, ensure_ascii=False) if body.xapi else None,
            result_json=json.dumps(body.result, ensure_ascii=False) if body.result else None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"ok": True, "id": row.id}

    @router.post("/progress")
    async def save_progress(
        body: ProgressIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        existing = (
            await db.execute(
                select(StudyProgress).where(
                    StudyProgress.user_id == user.id, StudyProgress.lesson_id == body.lesson_id
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.percent = body.percent
            existing.completed = body.completed
            existing.lesson_version = body.lesson_version
            existing.resume_json = json.dumps(body.resume, ensure_ascii=False) if body.resume else existing.resume_json
        else:
            db.add(
                StudyProgress(
                    user_id=user.id,
                    lesson_id=body.lesson_id,
                    lesson_version=body.lesson_version,
                    percent=body.percent,
                    completed=body.completed,
                    resume_json=json.dumps(body.resume, ensure_ascii=False) if body.resume else None,
                )
            )
        await db.commit()
        return {"ok": True}

    @router.get("/progress/mine")
    async def my_progress(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> list[dict]:
        rows = (
            await db.execute(select(StudyProgress).where(StudyProgress.user_id == user.id))
        ).scalars().all()
        return [
            {
                "lesson_id": r.lesson_id,
                "percent": r.percent,
                "completed": r.completed,
                "lesson_version": r.lesson_version,
            }
            for r in rows
        ]

    # ---------- Export ----------
    @router.get("/lessons/{lesson_id}/export.json")
    async def export_lesson_json(
        lesson_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        data = await get_lesson(lesson_id, db, user)  # type: ignore[misc]
        data["export"] = {"schemaVersion": "madrasti-study-1", "exported_at": _now().isoformat()}
        return data


def _curriculum_out(r: StudyCurriculumEntry) -> dict:
    return {
        "id": r.id,
        "lesson_code": r.lesson_code,
        "title": r.title,
        "title_ar": r.title_ar,
        "age_band": r.age_band,
        "proficiency": r.proficiency,
        "category": r.category,
        "topic": r.topic,
        "objectives": r.objectives,
        "sequence": r.sequence,
        "status": r.status,
        "approved_at": r.approved_at.isoformat() if r.approved_at else None,
    }


def _lesson_out(r: StudyLesson) -> dict:
    return {
        "id": r.id,
        "slug": r.slug,
        "title": r.title,
        "age_band": r.age_band,
        "category": r.category,
        "status": r.status,
        "current_version": r.current_version,
        "cover_url": r.cover_url,
        "curriculum_entry_id": r.curriculum_entry_id,
        "published_at": r.published_at.isoformat() if r.published_at else None,
    }


def _version_out(v: StudyLessonVersion) -> dict:
    try:
        content = json.loads(v.content_json or "{}")
    except json.JSONDecodeError:
        content = {}
    return {
        "version": v.version,
        "status": v.status,
        "objectives": v.objectives,
        "content": content,
        "change_note": v.change_note,
    }


def _activity_out(a: StudyActivity) -> dict:
    try:
        payload = json.loads(a.payload_json or "{}")
    except json.JSONDecodeError:
        payload = {}
    return {
        "id": a.id,
        "title": a.title,
        "activity_type": a.activity_type,
        "engine": a.engine,
        "payload": payload,
        "h5p_package_path": a.h5p_package_path,
        "max_score": a.max_score,
        "sequence": a.sequence,
        "lesson_version": a.lesson_version,
    }


def _job_out(j: StudyGenerationJob) -> dict:
    return {
        "id": j.id,
        "job_uid": j.job_uid,
        "kind": j.kind,
        "status": j.status,
        "progress_pct": j.progress_pct,
        "curriculum_entry_id": j.curriculum_entry_id,
        "lesson_id": j.lesson_id,
        "error_message": j.error_message,
        "created_at": j.created_at.isoformat() if j.created_at else None,
    }


def _persist_env_updates(updates: dict[str, str]) -> None:
    if not updates:
        return
    env_path = Path(__file__).resolve().parents[3] / ".env.study.local"
    existing: dict[str, str] = {}
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, _, v = line.partition("=")
                existing[k.strip()] = v.strip()
    existing.update(updates)
    env_path.write_text("\n".join(f"{k}={v}" for k, v in existing.items()) + "\n", encoding="utf-8")


register_module(
    ModuleSpec(
        code="study",
        name="Interactive Learning",
        description="AI Learning Studio, curriculum, lessons, H5P player, school distribution",
        default_enabled=True,
        register=register,
    )
)
