"""Interactive Learning System API (`/modules/study`)."""

from __future__ import annotations

import json
import re
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, Membership, MembershipRole, Organisation, User
from app.models.study import (
    StudyActivity,
    StudyActivityTemplate,
    StudyAssignment,
    StudyAttempt,
    StudyContentIndex,
    StudyContentIssue,
    StudyCurriculumEntry,
    StudyGenerationJob,
    StudyGenerationJobStep,
    StudyLesson,
    StudyLessonVersion,
    StudyMediaAsset,
    StudyProgress,
    StudyProviderUsage,
    StudyVisualTeachingTemplate,
    StudyVocabularyEntry,
)
from app.services.email import send_email
from app.modules.registry import ModuleSpec, register_module
from app.modules.study.access import (
    paid_generation_on,
    require_paid_generation,
    assert_can_play_lesson,
    require_study_access,
    require_study_admin,
    school_surfaces_on,
    study_allowlist,
    study_module_on,
    user_on_study_allowlist,
)
from app.modules.study.duplicates import duplicate_engine_status, find_duplicates, index_content
from app.modules.study.embeddings import embedding_status
from app.modules.study.content_quality import check_lesson, blocks_publication, summarize_reports
from app.modules.study.content_pipeline import gate_generated_content
from app.modules.study.generation import (
    WizardPayload,
    build_prompt_previews,
    estimate_image_cost_usd,
    estimate_wizard_cost,
)
from app.modules.study import providers as provider_clients
from app.modules.study.asset_library import persist_asset_bytes, register_asset_routes
from app.modules.study.audio_routes import register_audio_routes
from app.modules.study.recorder_routes import register_recorder_routes
from app.modules.study.recording_scripts_admin import register_recording_scripts_admin
from app.modules.study.characters import register_character_routes
from app.modules.study.library_register import register_library_register_routes
from app.modules.study.lesson_flow import (
    absolute_media_url,
    absolutize_payload_media,
    ensure_flow,
    lesson_counts,
    media_basename,
    normalize_page_media,
    parse_content,
    resolve_flow_steps,
    sync_page_images_after_cover_change,
)
from app.modules.study.school_surfaces import register_school_routes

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
    description: str | None = None
    proficiency: str | None = None
    difficulty: str | None = None
    estimated_minutes: int | None = None
    tags: list[str] | None = None


class LessonStatusIn(BaseModel):
    status: Literal["draft", "review", "approved", "published", "archived"]
    change_note: str | None = None
    # Admin override: publish even when soft quality/media checks fail (reasons are recorded).
    force: bool = False


class ActivityIn(BaseModel):
    title: str
    activity_type: str
    engine: Literal["h5p", "custom"] = "custom"
    payload: dict[str, Any] = Field(default_factory=dict)
    h5p_package_path: str | None = None
    max_score: int = 100
    sequence: int = 0
    lesson_version: int | None = None
    description: str | None = None
    standalone_available: bool = False
    depends_on_lesson: bool = True
    estimated_minutes: int | None = None


class LessonMetaPatch(BaseModel):
    title: str | None = None
    description: str | None = None
    cover_url: str | None = None
    category: str | None = None
    age_band: str | None = None
    proficiency: str | None = None
    difficulty: str | None = None
    estimated_minutes: int | None = None
    tags: list[str] | None = None
    objectives: str | None = None
    school_distributed: bool | None = None


class LessonFlowIn(BaseModel):
    flow: list[dict[str, Any]] = Field(default_factory=list)
    pages: list[dict[str, Any]] | None = None
    change_note: str | None = None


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


class AnswerCheckIn(BaseModel):
    question_id: str = Field(min_length=1, max_length=128)
    choice_id: str = Field(min_length=1, max_length=128)


class ActivityCheckIn(BaseModel):
    kind: Literal["classify", "parsing"]
    placed: dict[str, str] | None = None
    index: int = 0
    word: str | None = None
    role: str | None = None
    case: str | None = None
    mark: str | None = None


def _grade_classify(payload: dict[str, Any], placed: dict[str, str] | None) -> dict[str, Any]:
    raw_groups = payload.get("groups") or payload.get("categories") or []
    items: list[tuple[str, str]] = []
    if isinstance(raw_groups, list) and raw_groups and all(isinstance(g, dict) for g in raw_groups):
        n = 0
        for g in raw_groups:
            label = str(g.get("label") or g.get("name") or g.get("title") or "").strip()
            if not label:
                continue
            for m in (g.get("items") or g.get("words") or []):
                txt = m.strip() if isinstance(m, str) else str((m or {}).get("text") or (m or {}).get("word") or "").strip()
                if txt:
                    n += 1
                    items.append((f"c{n}", label))
    else:
        for i, it in enumerate(payload.get("items") or []):
            if isinstance(it, dict):
                txt = str(it.get("text") or it.get("word") or it.get("label") or "").strip()
                ans = str(it.get("answer") or it.get("group") or it.get("category") or "").strip()
                if txt and ans:
                    items.append((str(it.get("id") or i), ans))
    p = placed or {}
    score = sum(1 for item_id, ans in items if str(p.get(item_id) or "").strip() == ans)
    return {"score": score, "max_score": len(items)}


def _grade_parsing(
    payload: dict[str, Any], index: int, role: str | None, caze: str | None, mark: str | None
) -> dict[str, Any]:
    fields = payload.get("answer_fields") if isinstance(payload.get("answer_fields"), dict) else {}
    items: list[dict[str, str]] = []
    for it in payload.get("items") or []:
        if isinstance(it, dict):
            w = str(it.get("word") or it.get("target_word") or it.get("text") or "").strip()
            r = str(it.get("role") or it.get("function") or "").strip()
            c = str(it.get("case") or it.get("i3rab_case") or "").strip()
            mk = str(it.get("mark") or it.get("sign") or it.get("ending") or "").strip()
            if w and r:
                items.append({"word": w, "role": r, "case": c, "mark": mk})
    if not items:
        w = str(payload.get("target_word") or payload.get("word") or "").strip()
        r = str(payload.get("role") or fields.get("role") or "").strip()
        c = str(payload.get("case") or fields.get("case") or "").strip()
        mk = str(payload.get("mark") or fields.get("mark") or "").strip()
        if w and r:
            items.append({"word": w, "role": r, "case": c, "mark": mk})
    if not (0 <= index < len(items)):
        raise HTTPException(status_code=404, detail="Parsing item not found")
    target = items[index]
    gained = (
        int((role or "").strip() == target["role"])
        + int((caze or "").strip() == target["case"])
        + int((mark or "").strip() == target["mark"])
    )
    return {
        "gained": gained,
        "max_gained": 3,
        "explanation": str(payload.get("explanation") or "").strip() or None,
    }


def _correct_choice_ids(q: dict[str, Any]) -> list[str]:
    """Correct option ids using the same id and answer-key rules as the hub's normalizeChoices."""
    raw = q.get("choices") or q.get("options") or []
    if not isinstance(raw, list):
        return []
    ids: list[str] = []
    labels: list[str] = []
    correct: set[str] = set()
    for j, c in enumerate(raw):
        if isinstance(c, dict):
            cid = str(c.get("id") or j)
            labels.append(str(c.get("label") or c.get("text") or ""))
            if c.get("correct"):
                correct.add(cid)
        else:
            cid = str(j)
            labels.append(str(c))
        ids.append(cid)
    for key in ("correct_index", "answer_index", "answer"):
        v = q.get(key)
        if isinstance(v, int) and not isinstance(v, bool) and 0 <= v < len(ids):
            correct.add(ids[v])
    wanted = {str(x) for x in (q.get("correct_option_ids") or [])}
    correct.update(i for i in ids if i in wanted)
    answer = q.get("answer")
    if isinstance(answer, str):
        correct.update(ids[j] for j, label in enumerate(labels) if label == answer)
    return [i for i in ids if i in correct]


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
    xai_api_key: str | None = None
    xai_image_model: str | None = None
    xai_timeout_seconds: int | None = None
    xai_image_quality: str | None = None
    image_provider: str | None = None  # grok | recraft
    recraft_api_key: str | None = None
    recraft_model: str | None = None
    recraft_timeout_seconds: int | None = None
    deepgram_api_key: str | None = None
    deepgram_model: str | None = None
    deepgram_language: str | None = None
    deepgram_enabled: bool | None = None
    deepgram_timeout_seconds: int | None = None
    deepgram_max_retries: int | None = None
    deepgram_daily_limit: int | None = None
    deepgram_monthly_limit: int | None = None
    deepinfra_api_key: str | None = None
    deepinfra_tts_model: str | None = None
    deepinfra_tts_language: str | None = None
    deepinfra_tts_output_format: str | None = None
    deepinfra_tts_voice_id: str | None = None
    deepinfra_tts_enabled: bool | None = None
    deepinfra_max_cost_usd: float | None = None
    deepinfra_daily_limit_usd: float | None = None
    deepinfra_monthly_limit_usd: float | None = None
    elevenlabs_api_key: str | None = None
    elevenlabs_tts_model: str | None = None
    elevenlabs_tts_voice_id: str | None = None
    elevenlabs_tts_voice_name: str | None = None
    elevenlabs_tts_output_format: str | None = None
    elevenlabs_tts_enabled: bool | None = None
    tts_provider: str | None = None  # deepinfra | elevenlabs
    generation_budget_usd: float | None = None
    duplicate_similarity_threshold: float | None = None


class ElevenLabsPreviewIn(BaseModel):
    text: str | None = None
    voice_id: str | None = None
    model: str | None = None


class ElevenLabsVoiceSelectIn(BaseModel):
    voice_id: str
    voice_name: str | None = None
    model: str | None = None
    enable: bool | None = True


class JobEnqueueIn(BaseModel):
    kind: Literal["lesson", "curriculum_plan", "images"] = "lesson"
    curriculum_entry_id: int | None = None
    lesson_id: int | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


class ImageQueueGenerateIn(BaseModel):
    budget_approved: bool = False
    limit: int | None = Field(default=None, ge=1, le=50)
    job_ids: list[str] | None = None
    required_only: bool = False
    dry_run: bool = False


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
            "xai_key_configured": bool(provider_clients.xai_api_key()),
            "image_provider": provider_clients.active_image_provider(),
            "deepseek_model": settings.study_deepseek_model,
            "recraft_model": settings.study_recraft_model,
            "xai_image_model": getattr(settings, "study_xai_image_model", None),
            "budget_usd": getattr(settings, "study_generation_budget_usd", 0.0),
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

    @router.get("/studio/nav-counts")
    async def studio_nav_counts(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Lightweight sidebar badges (counts only)."""
        by_status = {
            str(row[0] or ""): int(row[1] or 0)
            for row in (
                await db.execute(
                    select(StudyLesson.status, func.count())
                    .group_by(StudyLesson.status)
                )
            ).all()
        }
        mad_ar = int(
            (
                await db.execute(
                    select(func.count()).select_from(StudyLesson).where(
                        StudyLesson.external_id.like("MAD-AR-%")
                    )
                )
            ).scalar()
            or 0
        )
        queued_jobs = int(
            (
                await db.execute(
                    select(func.count())
                    .select_from(StudyGenerationJob)
                    .where(StudyGenerationJob.status.in_(("queued", "running", "waiting")))
                )
            ).scalar()
            or 0
        )
        open_issues = int(
            (
                await db.execute(
                    select(func.count())
                    .select_from(StudyContentIssue)
                    .where(StudyContentIssue.review_status == "open")
                )
            ).scalar()
            or 0
        )
        return {
            "lessons_total": sum(by_status.values()),
            "mad_ar": mad_ar,
            "draft": by_status.get("draft", 0),
            "review": by_status.get("review", 0),
            "approved": by_status.get("approved", 0),
            "published": by_status.get("published", 0),
            "queue": queued_jobs,
            "quality_open": open_issues,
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
        limit: int = Query(500, ge=1, le=1000),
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
        rows = (await db.execute(stmt.limit(limit))).scalars().all()
        out = []
        for r in rows:
            item = _lesson_out(r)
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == r.id,
                        StudyLessonVersion.version == r.current_version,
                    )
                )
            ).scalar_one_or_none()
            content = parse_content(ver.content_json if ver else None)
            act_count = (
                await db.execute(
                    select(func.count()).select_from(StudyActivity).where(StudyActivity.lesson_id == r.id)
                )
            ).scalar() or 0
            pages = content.get("pages") if isinstance(content.get("pages"), list) else []
            item["page_count"] = len(pages)
            item["activity_count"] = int(act_count)
            out.append(item)
        return out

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
            description=body.description,
            proficiency=body.proficiency,
            difficulty=body.difficulty,
            estimated_minutes=body.estimated_minutes,
            tags_json=json.dumps(body.tags, ensure_ascii=False) if body.tags else None,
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
        user: User = Depends(get_current_user),
    ) -> dict:
        await assert_can_play_lesson(db, user, lesson_id)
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
        content = parse_content(ver.content_json if ver else None)
        flow = ensure_flow(content, activities=list(acts), cover_url=lesson.cover_url)
        # Persist backfilled flow once so editor/player share the same sequence
        if ver and content.get("flow") != flow:
            content["flow"] = flow
            ver.content_json = json.dumps(content, ensure_ascii=False)
            await db.commit()
        acts_out = [_activity_out(a) for a in acts]
        # Strip answer keys / hidden scripts for non-studio players
        if not user_on_study_allowlist(user):
            from app.modules.study.curriculum_batch_import import (
                sanitize_content_for_student,
                strip_student_payload,
            )

            for row in acts_out:
                if isinstance(row.get("payload"), dict):
                    row["payload"] = strip_student_payload(row["payload"])
            # Do not expose recording scripts / passages / hidden listening transcripts to students
            # (library_meta in content, plus the transcript fields on hidden-listening pages).
            content = sanitize_content_for_student(content)
        pages_raw = content.get("pages") if isinstance(content.get("pages"), list) else []
        pages = [normalize_page_media(p) if isinstance(p, dict) else p for p in pages_raw]
        images_raw = content.get("images") if isinstance(content.get("images"), list) else []
        images: list[dict[str, Any]] = []
        for im in images_raw:
            if not isinstance(im, dict):
                continue
            row = dict(im)
            if row.get("url"):
                row["url"] = absolute_media_url(str(row.get("url")))
            images.append(row)
        # Player/editor must see absolute media URLs (relative /uploads 404 on hub)
        # Canonical educational body is content.pages only (no dual lesson.pages drift)
        content_out = dict(content)
        content_out["pages"] = pages
        content_out["images"] = images
        steps = resolve_flow_steps(
            flow,
            pages=pages,
            activities=acts_out,
            cover_url=lesson.cover_url,
            images=images,
        )
        counts = lesson_counts(content, acts)
        out = _lesson_out(lesson)
        if not user_on_study_allowlist(user):
            from app.modules.study.curriculum_batch_import import sanitize_library_meta_for_student

            out["library_meta"] = sanitize_library_meta_for_student(out.get("library_meta"))
        out["cover_url"] = absolute_media_url(lesson.cover_url) or lesson.cover_url
        version_payload = _version_out(ver) if ver else None
        if version_payload is not None:
            version_payload["content"] = content_out
        out["version"] = version_payload
        out["content"] = content_out
        out["pages"] = pages  # mirror of content.pages for clients that read top-level
        out["activities"] = acts_out
        out["flow"] = flow
        out["steps"] = steps
        out["page_count"] = counts["page_count"]
        out["activity_count"] = counts["activity_count"]
        out["step_count"] = len(steps)
        out["canonical_pages_source"] = "content.pages"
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

    @router.patch("/lessons/{lesson_id}")
    async def patch_lesson_meta(
        lesson_id: int,
        body: LessonMetaPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(status_code=404, detail="Lesson not found")
        data = body.model_dump(exclude_unset=True)
        tags = data.pop("tags", None)
        objectives = data.pop("objectives", None)
        old_cover = lesson.cover_url
        new_cover = data.get("cover_url") if "cover_url" in data else None
        for k, v in data.items():
            setattr(lesson, k, v)
        if tags is not None:
            lesson.tags_json = json.dumps(tags, ensure_ascii=False)
        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == lesson.current_version,
                )
            )
        ).scalar_one_or_none()
        if objectives is not None and ver:
            ver.objectives = objectives
        # Cover change → sync shared / previous page illustrations (same file, not new artwork)
        if ver and new_cover and str(new_cover).strip() and str(new_cover) != str(old_cover or ""):
            content = parse_content(ver.content_json)
            content, n_synced = sync_page_images_after_cover_change(
                content, old_cover=old_cover, new_cover=str(new_cover)
            )
            if n_synced:
                acts = (
                    await db.execute(
                        select(StudyActivity).where(
                            StudyActivity.lesson_id == lesson.id,
                            StudyActivity.lesson_version == lesson.current_version,
                        )
                    )
                ).scalars().all()
                act_dicts = [
                    {
                        "id": a.id,
                        "title": a.title,
                        "activity_type": a.activity_type,
                        "sequence": a.sequence,
                    }
                    for a in acts
                ]
                content["flow"] = ensure_flow(content, activities=act_dicts, cover_url=str(new_cover))
                ver.content_json = json.dumps(content, ensure_ascii=False)
                if not ver.change_note:
                    ver.change_note = f"مزامنة صور الصفحات مع الغلاف ({n_synced})"
        # Editing published content creates a draft marker — caller should use new-version for pages
        if lesson.status == "published" and data:
            # Keep published snapshot; metadata-only edits stay on current version but note review
            pass
        await db.commit()
        await db.refresh(lesson)
        return _lesson_out(lesson)

    @router.put("/lessons/{lesson_id}/flow")
    async def put_lesson_flow(
        lesson_id: int,
        body: LessonFlowIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Save ordered lesson flow (cover/pages/activities/results) on current version."""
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
        if not ver:
            raise HTTPException(status_code=404, detail="Lesson version not found")
        content = parse_content(ver.content_json)
        if body.pages is not None:
            content["pages"] = body.pages
            # Keep content.images aligned with page-level media; keep each image's own metadata
            # (id, role, source, studio_brief_ar, alt_ar...) and images not tied to a page.
            old_images = [im for im in (content.get("images") or []) if isinstance(im, dict)]
            by_url = {media_basename(str(im.get("url") or "")): im for im in old_images if im.get("url")}
            by_page = {str(im.get("page_id")): im for im in old_images if im.get("page_id")}
            page_ids = {str(p.get("id")) for p in body.pages if isinstance(p, dict)}
            synced_images: list[dict[str, Any]] = [
                im for im in old_images if not im.get("page_id") and str(im.get("role") or "") == "cover"
            ]
            for p in body.pages:
                if not isinstance(p, dict):
                    continue
                url = p.get("image_url") or p.get("image")
                if url:
                    prev = by_url.get(media_basename(str(url))) or by_page.get(str(p.get("id"))) or {}
                    synced_images.append(
                        {
                            **prev,
                            "url": url,
                            "page_id": p.get("id"),
                            "alt": p.get("image_alt") or prev.get("alt") or "",
                        }
                    )
            for im in old_images:
                if im.get("page_id") and str(im.get("page_id")) not in page_ids:
                    continue
                if not im.get("page_id") and str(im.get("role") or "") != "cover" and im not in synced_images:
                    synced_images.append(im)
            content["images"] = synced_images
        content["flow"] = body.flow
        ver.content_json = json.dumps(content, ensure_ascii=False)
        if body.change_note:
            ver.change_note = body.change_note
        # Sync activity.sequence from flow order
        order = 0
        for step in body.flow:
            if step.get("kind") != "activity":
                continue
            try:
                aid = int(step.get("activity_id"))
            except (TypeError, ValueError):
                continue
            act = await db.get(StudyActivity, aid)
            if act and act.lesson_id == lesson.id:
                act.sequence = order
                order += 1
        await db.commit()
        return await get_lesson(lesson_id, db, user)  # type: ignore[misc]

    @router.patch("/activities/{activity_id}")
    async def patch_activity(
        activity_id: int,
        body: ActivityIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        act = await db.get(StudyActivity, activity_id)
        if not act:
            raise HTTPException(status_code=404, detail="Activity not found")
        act.title = body.title
        act.description = body.description
        act.activity_type = body.activity_type
        act.engine = body.engine
        act.payload_json = json.dumps(body.payload, ensure_ascii=False)
        act.h5p_package_path = body.h5p_package_path
        act.max_score = body.max_score
        act.sequence = body.sequence
        act.standalone_available = body.standalone_available
        act.depends_on_lesson = body.depends_on_lesson
        act.estimated_minutes = body.estimated_minutes
        await db.commit()
        await db.refresh(act)
        return _activity_out(act)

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
        forced_reasons: list[str] = []

        def _soft(detail: str) -> None:
            """Soft check: blocks unless the admin chose to publish anyway."""
            if not body.force:
                raise HTTPException(status_code=400, detail=detail)
            forced_reasons.append(detail)

        if body.status == "approved" and lesson.status not in ("draft", "review", "approved"):
            raise HTTPException(status_code=400, detail="Only draft/review lessons can be approved")
        if body.status == "published" and lesson.status not in ("approved", "published"):
            # Flow is draft/review -> approved (ready to publish) -> published.
            raise HTTPException(
                status_code=400,
                detail="Human approval required before publishing: approve the lesson first (معتمد — جاهز للنشر)",
            )
        if body.status in ("approved", "published"):
            # Lightweight publish validation
            if not (lesson.title or "").strip():
                raise HTTPException(status_code=400, detail="العنوان مطلوب قبل الاعتماد")
            if not lesson.cover_url and body.status == "published":
                raise HTTPException(status_code=400, detail="صورة الغلاف مطلوبة قبل النشر")
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == lesson.id,
                        StudyLessonVersion.version == lesson.current_version,
                    )
                )
            ).scalar_one_or_none()
            if not ver or not (ver.objectives or "").strip():
                raise HTTPException(status_code=400, detail="الأهداف التعليمية مطلوبة قبل الاعتماد/النشر")
            # Central library / curriculum pilot: linguistic + educational approvals mandatory
            if body.status == "published":
                if not bool(getattr(lesson, "linguistic_approved", False)):
                    raise HTTPException(status_code=400, detail="الموافقة اللغوية مطلوبة قبل النشر")
                if not bool(getattr(lesson, "educational_approved", False)):
                    raise HTTPException(status_code=400, detail="الموافقة التربوية مطلوبة قبل النشر")
            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                content = {}
            # Content Quality gate
            activities_list = (
                await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson.id))
            ).scalars().all()
            lesson_dict = {
                "id": lesson.id,
                "external_id": lesson.external_id,
                "title": lesson.title,
                "category": lesson.category,
                "objectives": ver.objectives,
                "status": lesson.status,
                "library_meta": content.get("library_meta") or {},
                "content": content,
                "activities": [
                    {
                        "id": a.id,
                        "title": a.title,
                        "activity_type": a.activity_type,
                        "payload": json.loads(a.payload_json or "{}") if a.payload_json else {},
                    }
                    for a in activities_list
                ],
                "linguistic_approved": getattr(lesson, "linguistic_approved", False),
                "educational_approved": getattr(lesson, "educational_approved", False),
            }
            quality_report = check_lesson(lesson_dict)
            blocked, reasons = blocks_publication(quality_report)
            from app.modules.study.content_integrity import validate_referential_integrity

            integrity = validate_referential_integrity(
                {
                    **lesson_dict,
                    "current_version": lesson.current_version,
                    "version_status": getattr(ver, "status", None),
                    "school_distributed": bool(getattr(lesson, "school_distributed", False)),
                    "cover_url": lesson.cover_url,
                }
            )
            if not integrity.get("ok"):
                blocked = True
                reasons = list(reasons) + [
                    f"{i.get('code')}:{i.get('message')}" for i in (integrity.get("issues") or [])[:5]
                ]
            if blocked:
                _soft(f"جودة المحتوى تمنع {body.status}: {'; '.join(str(r) for r in reasons[:3])}")
            pages = content.get("pages") or []
            if not pages:
                raise HTTPException(status_code=400, detail="محتوى الصفحات مطلوب قبل الاعتماد/النشر")
            if body.status == "published":
                missing_page_imgs = [
                    str(p.get("id") or i)
                    for i, p in enumerate(pages)
                    if isinstance(p, dict) and not (p.get("image") or p.get("image_url"))
                ]
                if missing_page_imgs and not _media_gate_approved(lesson):
                    _soft(f"صور الصفحات مطلوبة قبل النشر (ناقص: {', '.join(missing_page_imgs[:8])})")
                # Audio-required library items cannot publish without approved human clips
                meta = {}
                try:
                    meta = json.loads(getattr(lesson, "library_meta_json", None) or "{}")
                except json.JSONDecodeError:
                    meta = content.get("library_meta") or {}
                if bool(meta.get("audio_required")):
                    # Publish only when every required audio clip is approved (no blanket block).
                    from app.models.study import StudyAudioClip

                    req_jobs = [
                        j
                        for j in (meta.get("recording_jobs") or [])
                        if isinstance(j, dict) and j.get("required_for_activity")
                    ]
                    clip_ids = [int(j["audio_clip_id"]) for j in req_jobs if j.get("audio_clip_id")]
                    approved_ids: set[int] = set()
                    if clip_ids:
                        approved_ids = set(
                            (
                                await db.execute(
                                    select(StudyAudioClip.id).where(
                                        StudyAudioClip.id.in_(clip_ids),
                                        StudyAudioClip.status == "approved",
                                    )
                                )
                            ).scalars().all()
                        )
                    if not req_jobs or any(
                        int(j.get("audio_clip_id") or 0) not in approved_ids for j in req_jobs
                    ):
                        _soft("الصوت المطلوب غير معتمد بعد — يلزم اعتماد كل المقاطع المطلوبة قبل النشر")
                acts = (
                    await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson.id))
                ).scalars().all()
                for act in acts:
                    if act.activity_type == "interactive_video":
                        try:
                            payload = json.loads(act.payload_json or "{}")
                        except json.JSONDecodeError:
                            payload = {}
                        if not (payload.get("video_url") or payload.get("src") or act.h5p_package_path):
                            _soft("نشاط الفيديو التفاعلي يحتاج ملف فيديو قبل النشر")
                    if act.activity_type in ("dictation", "pronunciation"):
                        try:
                            payload = json.loads(act.payload_json or "{}")
                        except json.JSONDecodeError:
                            payload = {}
                        if act.activity_type == "dictation" and not (
                            payload.get("audio_url") or payload.get("audio")
                        ):
                            _soft("نشاط الإملاء يحتاج تسجيلاً صوتياً معتمداً قبل النشر")
        prev_status = lesson.status
        lesson.status = body.status
        if body.status == "published":
            lesson.published_at = _now()
        if body.status == "archived" or body.status == "draft" and prev_status == "published":
            # Unpublish / archive: keep historical published_at for audit
            pass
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
            if forced_reasons:
                note = (body.change_note or "").strip()
                ver.change_note = (
                    (note + " | " if note else "") + "تجاوز المسؤول: " + "; ".join(forced_reasons)
                )[:500]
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
            description=body.description,
            engine=body.engine,
            payload_json=json.dumps(body.payload, ensure_ascii=False),
            h5p_package_path=body.h5p_package_path,
            max_score=body.max_score,
            sequence=body.sequence,
            standalone_available=body.standalone_available,
            depends_on_lesson=body.depends_on_lesson,
            estimated_minutes=body.estimated_minutes,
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

    # ---------- Content Quality ----------
    @router.post("/quality/scan")
    async def quality_scan(
        lesson_id: int | None = Query(None),
        persist: bool = Query(True),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Scan lessons for quality issues. Optionally persist open issues."""
        if lesson_id:
            lessons = [await db.get(StudyLesson, lesson_id)]
            if not lessons[0]:
                raise HTTPException(status_code=404, detail="Lesson not found")
        else:
            lessons = (await db.execute(select(StudyLesson))).scalars().all()

        reports = []
        for lesson in lessons:
            if not lesson:
                continue
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == lesson.id,
                        StudyLessonVersion.version == lesson.current_version,
                    )
                )
            ).scalar_one_or_none()
            if not ver:
                continue
            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                content = {}
            activities = (
                await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson.id))
            ).scalars().all()
            lesson_dict = {
                "id": lesson.id,
                "external_id": lesson.external_id,
                "title": lesson.title,
                "category": lesson.category,
                "objectives": ver.objectives,
                "status": lesson.status,
                "library_meta": content.get("library_meta") or {},
                "content": content,
                "activities": [
                    {
                        "id": a.id,
                        "title": a.title,
                        "activity_type": a.activity_type,
                        "payload": json.loads(a.payload_json or "{}") if a.payload_json else {},
                    }
                    for a in activities
                ],
                "linguistic_approved": getattr(lesson, "linguistic_approved", False),
                "educational_approved": getattr(lesson, "educational_approved", False),
            }
            report = check_lesson(lesson_dict)
            reports.append(report)

            if persist and report.get("issues"):
                # Delete existing open issues for this lesson
                await db.execute(
                    select(StudyContentIssue).where(
                        StudyContentIssue.lesson_id == lesson.id,
                        StudyContentIssue.review_status == "open",
                    )
                )
                # Insert new issues
                for iss in report.get("issues") or []:
                    db.add(
                        StudyContentIssue(
                            lesson_id=lesson.id,
                            external_id=iss.get("external_id"),
                            page_ref=iss.get("page_ref"),
                            issue_code=iss.get("code"),
                            severity=iss.get("severity"),
                            message=iss.get("message"),
                            field_name=iss.get("field"),
                            original_text=(iss.get("original") or "")[:5000],
                            suggested_text=(iss.get("suggested") or "")[:5000],
                            review_status="open",
                            advisory=iss.get("advisory", False),
                            category_id=report.get("category_id"),
                        )
                    )
                await db.commit()

        summary = summarize_reports(reports)
        # Cap response size
        max_issues_per_report = 50
        for r in reports:
            if len(r.get("issues", [])) > max_issues_per_report:
                r["issues"] = r["issues"][:max_issues_per_report]
                r["truncated"] = True
        return {"summary": summary, "reports": reports, "persisted": persist}

    @router.get("/quality/issues")
    async def quality_issues(
        category_id: str | None = Query(None),
        severity: str | None = Query(None),
        review_status: str | None = Query(None),
        issue_code: str | None = Query(None),
        lesson_id: int | None = Query(None),
        offset: int = Query(0, ge=0),
        limit: int = Query(100, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """List content quality issues with filters."""
        q = select(StudyContentIssue)
        if category_id:
            q = q.where(StudyContentIssue.category_id == category_id)
        if severity:
            q = q.where(StudyContentIssue.severity == severity)
        if review_status:
            q = q.where(StudyContentIssue.review_status == review_status)
        if issue_code:
            q = q.where(StudyContentIssue.issue_code == issue_code)
        if lesson_id:
            q = q.where(StudyContentIssue.lesson_id == lesson_id)
        q = q.order_by(StudyContentIssue.created_at.desc()).offset(offset).limit(limit)
        issues = (await db.execute(q)).scalars().all()
        total = (await db.execute(select(func.count()).select_from(StudyContentIssue))).scalar()
        return {
            "total": total,
            "offset": offset,
            "limit": limit,
            "items": [
                {
                    "id": i.id,
                    "lesson_id": i.lesson_id,
                    "external_id": i.external_id,
                    "page_ref": i.page_ref,
                    "issue_code": i.issue_code,
                    "severity": i.severity,
                    "message": i.message,
                    "field_name": i.field_name,
                    "original_text": i.original_text,
                    "suggested_text": i.suggested_text,
                    "review_status": i.review_status,
                    "advisory": i.advisory,
                    "category_id": i.category_id,
                    "reviewer_note": i.reviewer_note,
                    "created_at": i.created_at.isoformat() if i.created_at else None,
                }
                for i in issues
            ],
        }

    class IssueReviewIn(BaseModel):
        status: Literal["approved", "rejected", "edited"]
        note: str | None = None
        edited_text: str | None = None

    @router.post("/quality/issues/{issue_id}/review")
    async def quality_issue_review(
        issue_id: int,
        body: IssueReviewIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Review a content quality issue."""
        issue = await db.get(StudyContentIssue, issue_id)
        if not issue:
            raise HTTPException(status_code=404, detail="Issue not found")
        issue.review_status = body.status
        issue.reviewer_user_id = user.id
        issue.reviewer_note = body.note
        if body.status == "edited" and body.edited_text:
            # Store revision history
            history = []
            if issue.revision_json:
                try:
                    history = json.loads(issue.revision_json)
                except json.JSONDecodeError:
                    history = []
            history.append(
                {
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "user_id": user.id,
                    "original": issue.original_text,
                    "suggested": issue.suggested_text,
                    "edited": body.edited_text,
                }
            )
            issue.revision_json = json.dumps(history, ensure_ascii=False)
        await db.commit()
        return {"ok": True, "issue_id": issue_id, "status": body.status}

    @router.post("/quality/check-lesson/{lesson_id}")
    async def quality_check_lesson(
        lesson_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Check one lesson without persisting issues."""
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
        if not ver:
            raise HTTPException(status_code=404, detail="Lesson version not found")
        try:
            content = json.loads(ver.content_json or "{}")
        except json.JSONDecodeError:
            content = {}
        activities = (
            await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson.id))
        ).scalars().all()
        lesson_dict = {
            "id": lesson.id,
            "external_id": lesson.external_id,
            "title": lesson.title,
            "category": lesson.category,
            "objectives": ver.objectives,
            "status": lesson.status,
            "library_meta": content.get("library_meta") or {},
            "content": content,
            "activities": [
                {
                    "id": a.id,
                    "title": a.title,
                    "activity_type": a.activity_type,
                    "payload": json.loads(a.payload_json or "{}") if a.payload_json else {},
                }
                for a in activities
            ],
            "linguistic_approved": getattr(lesson, "linguistic_approved", False),
            "educational_approved": getattr(lesson, "educational_approved", False),
        }
        return check_lesson(lesson_dict)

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
            "grok": {
                "api_key_masked": _mask_secret(provider_clients.xai_api_key() or None),
                "base_url": getattr(settings, "study_xai_base_url", None) or "https://api.x.ai/v1",
                "model": getattr(settings, "study_xai_image_model", None) or "grok-imagine-image-2.0",
                "quality": getattr(settings, "study_xai_image_quality", None) or "low",
                "timeout_seconds": getattr(settings, "study_xai_timeout_seconds", None) or 120,
                "configured": bool(provider_clients.xai_api_key()),
                "active": provider_clients.active_image_provider() == "grok",
                "menu_name_ar": "Grok (xAI) — توليد الصور",
            },
            "recraft": {
                "api_key_masked": _mask_secret(settings.study_recraft_api_key),
                "base_url": settings.study_recraft_base_url,
                "model": settings.study_recraft_model,
                "timeout_seconds": settings.study_recraft_timeout_seconds,
                "configured": bool(settings.study_recraft_api_key),
                "active": provider_clients.active_image_provider() == "recraft",
            },
            "image_provider": provider_clients.active_image_provider(),
            "deepgram": {
                "api_key_masked": _mask_secret(settings.study_deepgram_api_key),
                "base_url": settings.study_deepgram_base_url,
                "model": settings.study_deepgram_model,
                "language": settings.study_deepgram_language,
                "enabled": bool(settings.study_deepgram_enabled),
                "timeout_seconds": settings.study_deepgram_timeout_seconds,
                "max_retries": settings.study_deepgram_max_retries,
                "daily_limit": settings.study_deepgram_daily_limit,
                "monthly_limit": settings.study_deepgram_monthly_limit,
                "configured": bool(settings.study_deepgram_api_key),
                "arabic_stt_supported": True,
                "arabic_tts_supported": False,
                "capabilities": [
                    "speech_to_text",
                    "word_match_feedback",
                    "not_phonetic_pronunciation_scoring",
                ],
            },
            "deepinfra": {
                "api_key_masked": _mask_secret(settings.study_deepinfra_api_key),
                "base_url": settings.study_deepinfra_base_url,
                "tts_model": settings.study_deepinfra_tts_model,
                "tts_language": settings.study_deepinfra_tts_language,
                "tts_output_format": settings.study_deepinfra_tts_output_format,
                "tts_voice_id": settings.study_deepinfra_tts_voice_id,
                "tts_enabled": bool(settings.study_deepinfra_tts_enabled),
                "max_cost_usd": settings.study_deepinfra_max_cost_usd,
                "daily_limit_usd": settings.study_deepinfra_daily_limit_usd,
                "monthly_limit_usd": settings.study_deepinfra_monthly_limit_usd,
                "configured": bool(settings.study_deepinfra_api_key),
                "menu_name_ar": "DeepInfra — توليد الأصوات",
                "chatterbox": provider_clients.DEEPINFRA_CHATTERBOX_PARAMS,
            },
            "elevenlabs": {
                "api_key_masked": _mask_secret(settings.study_elevenlabs_api_key),
                "base_url": settings.study_elevenlabs_base_url,
                "tts_model": settings.study_elevenlabs_tts_model,
                "tts_voice_id": settings.study_elevenlabs_tts_voice_id,
                "tts_voice_name": settings.study_elevenlabs_tts_voice_name,
                "tts_output_format": settings.study_elevenlabs_tts_output_format,
                "tts_enabled": bool(settings.study_elevenlabs_tts_enabled),
                "configured": bool(settings.study_elevenlabs_api_key),
                "models": provider_clients.ELEVENLABS_MODELS,
                "preview_text_ar": provider_clients.ELEVENLABS_PREVIEW_TEXT_AR,
                "menu_name_ar": "ElevenLabs — أصوات عربية",
                "school_reads_with_tashkeel": True,
                "school_script_field": "recording_script_ar / text_vocalised",
            },
            "tts_provider": getattr(settings, "study_tts_provider", None) or "deepinfra",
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
        if body.xai_api_key is not None:
            settings.study_xai_api_key = body.xai_api_key.strip() or None
            updates["STUDY_XAI_API_KEY"] = body.xai_api_key.strip()
        if body.xai_image_model:
            settings.study_xai_image_model = body.xai_image_model.strip()
            updates["STUDY_XAI_IMAGE_MODEL"] = settings.study_xai_image_model
        if body.xai_timeout_seconds is not None:
            settings.study_xai_timeout_seconds = body.xai_timeout_seconds
            updates["STUDY_XAI_TIMEOUT_SECONDS"] = str(body.xai_timeout_seconds)
        if body.xai_image_quality:
            q = body.xai_image_quality.strip().lower()
            if q in ("low", "medium", "auto"):
                settings.study_xai_image_quality = q
                updates["STUDY_XAI_IMAGE_QUALITY"] = q
        if body.image_provider:
            pref = body.image_provider.strip().lower()
            if pref in ("grok", "recraft"):
                settings.study_image_provider = pref
                updates["STUDY_IMAGE_PROVIDER"] = pref
        if body.recraft_api_key is not None:
            settings.study_recraft_api_key = body.recraft_api_key.strip() or None
            updates["STUDY_RECRAFT_API_KEY"] = body.recraft_api_key.strip()
        if body.recraft_model:
            settings.study_recraft_model = body.recraft_model.strip()
            updates["STUDY_RECRAFT_MODEL"] = settings.study_recraft_model
        if body.recraft_timeout_seconds is not None:
            settings.study_recraft_timeout_seconds = body.recraft_timeout_seconds
            updates["STUDY_RECRAFT_TIMEOUT_SECONDS"] = str(body.recraft_timeout_seconds)
        if body.deepgram_api_key is not None:
            settings.study_deepgram_api_key = body.deepgram_api_key.strip() or None
            updates["STUDY_DEEPGRAM_API_KEY"] = body.deepgram_api_key.strip()
        if body.deepgram_model:
            settings.study_deepgram_model = body.deepgram_model.strip()
            updates["STUDY_DEEPGRAM_MODEL"] = settings.study_deepgram_model
        if body.deepgram_language:
            settings.study_deepgram_language = body.deepgram_language.strip()
            updates["STUDY_DEEPGRAM_LANGUAGE"] = settings.study_deepgram_language
        if body.deepgram_enabled is not None:
            settings.study_deepgram_enabled = bool(body.deepgram_enabled)
            updates["STUDY_DEEPGRAM_ENABLED"] = "true" if settings.study_deepgram_enabled else "false"
        if body.deepgram_timeout_seconds is not None:
            settings.study_deepgram_timeout_seconds = body.deepgram_timeout_seconds
            updates["STUDY_DEEPGRAM_TIMEOUT_SECONDS"] = str(body.deepgram_timeout_seconds)
        if body.deepgram_max_retries is not None:
            settings.study_deepgram_max_retries = body.deepgram_max_retries
            updates["STUDY_DEEPGRAM_MAX_RETRIES"] = str(body.deepgram_max_retries)
        if body.deepgram_daily_limit is not None:
            settings.study_deepgram_daily_limit = int(body.deepgram_daily_limit)
            updates["STUDY_DEEPGRAM_DAILY_LIMIT"] = str(body.deepgram_daily_limit)
        if body.deepgram_monthly_limit is not None:
            settings.study_deepgram_monthly_limit = int(body.deepgram_monthly_limit)
            updates["STUDY_DEEPGRAM_MONTHLY_LIMIT"] = str(body.deepgram_monthly_limit)
        if body.deepinfra_api_key is not None:
            settings.study_deepinfra_api_key = body.deepinfra_api_key.strip() or None
            updates["STUDY_DEEPINFRA_API_KEY"] = body.deepinfra_api_key.strip()
        if body.deepinfra_tts_model:
            settings.study_deepinfra_tts_model = body.deepinfra_tts_model.strip()
            updates["STUDY_DEEPINFRA_TTS_MODEL"] = settings.study_deepinfra_tts_model
        if body.deepinfra_tts_language:
            settings.study_deepinfra_tts_language = body.deepinfra_tts_language.strip()
            updates["STUDY_DEEPINFRA_TTS_LANGUAGE"] = settings.study_deepinfra_tts_language
        if body.deepinfra_tts_output_format:
            settings.study_deepinfra_tts_output_format = body.deepinfra_tts_output_format.strip()
            updates["STUDY_DEEPINFRA_TTS_OUTPUT_FORMAT"] = settings.study_deepinfra_tts_output_format
        if body.deepinfra_tts_voice_id is not None:
            settings.study_deepinfra_tts_voice_id = body.deepinfra_tts_voice_id.strip() or None
            updates["STUDY_DEEPINFRA_TTS_VOICE_ID"] = body.deepinfra_tts_voice_id.strip()
        if body.deepinfra_tts_enabled is not None:
            settings.study_deepinfra_tts_enabled = bool(body.deepinfra_tts_enabled)
            updates["STUDY_DEEPINFRA_TTS_ENABLED"] = "true" if settings.study_deepinfra_tts_enabled else "false"
        if body.deepinfra_max_cost_usd is not None:
            settings.study_deepinfra_max_cost_usd = float(body.deepinfra_max_cost_usd)
            updates["STUDY_DEEPINFRA_MAX_COST_USD"] = str(body.deepinfra_max_cost_usd)
        if body.deepinfra_daily_limit_usd is not None:
            settings.study_deepinfra_daily_limit_usd = float(body.deepinfra_daily_limit_usd)
            updates["STUDY_DEEPINFRA_DAILY_LIMIT_USD"] = str(body.deepinfra_daily_limit_usd)
        if body.deepinfra_monthly_limit_usd is not None:
            settings.study_deepinfra_monthly_limit_usd = float(body.deepinfra_monthly_limit_usd)
            updates["STUDY_DEEPINFRA_MONTHLY_LIMIT_USD"] = str(body.deepinfra_monthly_limit_usd)
        if body.elevenlabs_api_key is not None:
            settings.study_elevenlabs_api_key = body.elevenlabs_api_key.strip() or None
            updates["STUDY_ELEVENLABS_API_KEY"] = body.elevenlabs_api_key.strip()
        if body.elevenlabs_tts_model:
            settings.study_elevenlabs_tts_model = body.elevenlabs_tts_model.strip()
            updates["STUDY_ELEVENLABS_TTS_MODEL"] = settings.study_elevenlabs_tts_model
        if body.elevenlabs_tts_voice_id is not None:
            vid = body.elevenlabs_tts_voice_id.strip()
            # Guard against pasting email / account labels into voice_id.
            if vid and ("@" in vid or " " in vid or len(vid) < 8):
                raise HTTPException(
                    status_code=400,
                    detail="ElevenLabs voice_id invalid — use Load Voices and pick a voice (not an email).",
                )
            settings.study_elevenlabs_tts_voice_id = vid or None
            updates["STUDY_ELEVENLABS_TTS_VOICE_ID"] = vid
        if body.elevenlabs_tts_voice_name is not None:
            settings.study_elevenlabs_tts_voice_name = body.elevenlabs_tts_voice_name.strip() or None
            updates["STUDY_ELEVENLABS_TTS_VOICE_NAME"] = body.elevenlabs_tts_voice_name.strip()
        if body.elevenlabs_tts_output_format:
            settings.study_elevenlabs_tts_output_format = body.elevenlabs_tts_output_format.strip()
            updates["STUDY_ELEVENLABS_TTS_OUTPUT_FORMAT"] = settings.study_elevenlabs_tts_output_format
        if body.elevenlabs_tts_enabled is not None:
            settings.study_elevenlabs_tts_enabled = bool(body.elevenlabs_tts_enabled)
            updates["STUDY_ELEVENLABS_TTS_ENABLED"] = "true" if settings.study_elevenlabs_tts_enabled else "false"
            if settings.study_elevenlabs_tts_enabled:
                settings.study_tts_provider = "elevenlabs"
                updates["STUDY_TTS_PROVIDER"] = "elevenlabs"
        if body.tts_provider is not None:
            pref = body.tts_provider.strip().lower()
            if pref in ("deepinfra", "elevenlabs"):
                settings.study_tts_provider = pref
                updates["STUDY_TTS_PROVIDER"] = pref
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

    @router.post("/providers/grok/test")
    async def test_grok(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.grok_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.post("/providers/deepgram/test")
    async def test_deepgram(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.deepgram_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.post("/providers/deepinfra/test")
    async def test_deepinfra(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.deepinfra_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.post("/providers/elevenlabs/test")
    async def test_elevenlabs(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.elevenlabs_test_connection()
        except Exception as e:
            return {"ok": False, "detail": str(e)}

    @router.get("/providers/elevenlabs/voices")
    async def elevenlabs_voices(user: User = Depends(require_study_admin)) -> dict:
        try:
            return await provider_clients.elevenlabs_list_voices()
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e)) from e

    @router.post("/providers/elevenlabs/preview")
    async def elevenlabs_preview(
        body: ElevenLabsPreviewIn,
        user: User = Depends(require_study_admin),
    ) -> dict:
        try:
            return await provider_clients.elevenlabs_tts_preview(
                text=body.text,
                voice_id=body.voice_id,
                model=body.model,
            )
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e)) from e

    @router.post("/providers/elevenlabs/select-voice")
    async def elevenlabs_select_voice(
        body: ElevenLabsVoiceSelectIn,
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Atomically save the chosen school narration voice (+ optional enable)."""
        vid = (body.voice_id or "").strip()
        if not vid or "@" in vid or " " in vid or len(vid) < 8:
            raise HTTPException(status_code=400, detail="معرّف الصوت غير صالح")
        # Resolve official name from ElevenLabs by ID — never keep a stale previous name.
        resolved = await provider_clients.elevenlabs_resolve_voice(vid)
        name = None
        if resolved and resolved.get("name"):
            name = str(resolved["name"]).strip()
        elif (body.voice_name or "").strip():
            name = body.voice_name.strip()
        # Prove TTS works with this ID before saving.
        try:
            await provider_clients.elevenlabs_tts_generate(
                text="مَرْحَبًا.",
                voice_id=vid,
                require_enabled=False,
            )
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"تعذّر استخدام هذا Voice ID عبر الـ API: {e}",
            ) from e
        settings.study_elevenlabs_tts_voice_id = vid
        settings.study_elevenlabs_tts_voice_name = name
        updates = {
            "STUDY_ELEVENLABS_TTS_VOICE_ID": vid,
            "STUDY_ELEVENLABS_TTS_VOICE_NAME": name or "",
        }
        if body.model:
            settings.study_elevenlabs_tts_model = body.model.strip()
            updates["STUDY_ELEVENLABS_TTS_MODEL"] = settings.study_elevenlabs_tts_model
        if body.enable is not False:
            settings.study_elevenlabs_tts_enabled = True
            settings.study_tts_provider = "elevenlabs"
            updates["STUDY_ELEVENLABS_TTS_ENABLED"] = "true"
            updates["STUDY_TTS_PROVIDER"] = "elevenlabs"
        _persist_env_updates(updates)
        return {
            "ok": True,
            "tts_voice_id": settings.study_elevenlabs_tts_voice_id,
            "tts_voice_name": settings.study_elevenlabs_tts_voice_name,
            "tts_model": settings.study_elevenlabs_tts_model,
            "tts_enabled": bool(settings.study_elevenlabs_tts_enabled),
            "tts_provider": settings.study_tts_provider,
            "resolved_from": (resolved or {}).get("source"),
            "school_reads_with_tashkeel": True,
            "note_ar": f"حُفظ الصوت: {name or vid}. القراءة تستخدم النص المشكّل دون حذف التشكيل.",
        }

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
        role: str = Query("page"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.image_optimize import IMAGE_SIZE_GUIDE, optimize_image_bytes

        _IMAGE_ROOT.mkdir(parents=True, exist_ok=True)
        raw_name = file.filename or "upload.bin"
        content = await file.read()
        mime = file.content_type or "application/octet-stream"
        meta: dict[str, Any] = {}
        if kind in ("image", "illustration", "cover") or mime.startswith("image/"):
            opt_role = role if role in IMAGE_SIZE_GUIDE else ("cover" if kind == "cover" else "page")
            try:
                opt = optimize_image_bytes(content, role=opt_role, prefer_webp=True, source_mime=mime)  # type: ignore[arg-type]
                content = opt.data
                mime = opt.mime_type
                ext = opt.ext
                meta = {
                    "width": opt.width,
                    "height": opt.height,
                    "bytes_in": opt.original_bytes,
                    "bytes_out": opt.optimized_bytes,
                    "role": opt_role,
                    "guide": IMAGE_SIZE_GUIDE.get(opt_role),
                }
            except Exception:
                ext = Path(raw_name).suffix.lower() or ".bin"
        else:
            ext = Path(raw_name).suffix.lower() or ".bin"
        fname = f"{uuid.uuid4().hex}{ext}"
        dest = _IMAGE_ROOT / fname
        dest.write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/study/images/{fname}"
        asset = StudyMediaAsset(
            kind=kind,
            title=title or raw_name,
            file_path=str(dest),
            public_url=url,
            mime_type=mime,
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
            "mime_type": mime,
            "optimized": bool(meta),
            **meta,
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
        user: User = Depends(get_current_user),
    ) -> dict:
        await assert_can_play_lesson(db, user, body.lesson_id)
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

    @router.post("/activities/{activity_id}/check-answer")
    async def check_answer(
        activity_id: int,
        body: AnswerCheckIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Mark one multiple-choice answer on the server (students never receive the answer key)."""
        act = await db.get(StudyActivity, activity_id)
        if not act:
            raise HTTPException(status_code=404, detail="Activity not found")
        await assert_can_play_lesson(db, user, act.lesson_id)
        try:
            payload = json.loads(act.payload_json or "{}")
        except json.JSONDecodeError:
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        questions = payload.get("questions") or payload.get("items") or []
        if not questions and payload.get("prompt") and (payload.get("options") or payload.get("choices")):
            questions = [payload]
        question = None
        for i, q in enumerate(questions if isinstance(questions, list) else []):
            if isinstance(q, dict) and str(q.get("id") or i) == body.question_id:
                question = q
                break
        if question is None:
            raise HTTPException(status_code=404, detail="Question not found")
        correct_ids = _correct_choice_ids(question)
        if not correct_ids:
            raise HTTPException(status_code=422, detail="This question has no automatic answer")
        return {
            "correct": body.choice_id in correct_ids,
            "correct_choice_ids": correct_ids,
            "explanation": str(question.get("explanation") or "").strip() or None,
        }

    @router.post("/activities/{activity_id}/check-activity")
    async def check_activity(
        activity_id: int,
        body: ActivityCheckIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Mark classify (sorting) and parsing (i'rab) activities on the server."""
        act = await db.get(StudyActivity, activity_id)
        if not act:
            raise HTTPException(status_code=404, detail="Activity not found")
        await assert_can_play_lesson(db, user, act.lesson_id)
        try:
            payload = json.loads(act.payload_json or "{}")
        except json.JSONDecodeError:
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        if body.kind == "classify":
            return _grade_classify(payload, body.placed)
        return _grade_parsing(payload, body.index, body.role, body.case, body.mark)

    @router.post("/progress")
    async def save_progress(
        body: ProgressIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        await assert_can_play_lesson(db, user, body.lesson_id)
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
        lesson_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        if lesson_id is not None:
            await assert_can_play_lesson(db, user, lesson_id)
        elif not user_on_study_allowlist(user):
            # School staff may only query when scoped to a lesson
            raise HTTPException(status_code=400, detail="lesson_id required")
        stmt = select(StudyProgress).where(StudyProgress.user_id == user.id)
        if lesson_id is not None:
            stmt = stmt.where(StudyProgress.lesson_id == lesson_id)
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for r in rows:
            resume = None
            if r.resume_json:
                try:
                    resume = json.loads(r.resume_json)
                except json.JSONDecodeError:
                    resume = None
            out.append(
                {
                    "lesson_id": r.lesson_id,
                    "percent": r.percent,
                    "completed": r.completed,
                    "lesson_version": r.lesson_version,
                    "resume": resume,
                }
            )
        return out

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

    @router.get("/admin/monitoring")
    async def admin_il_monitoring(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Platform admin Interactive Learning metrics (no private student answers)."""
        from app.core.management_access import interactive_learning_status
        from app.models import SchoolSubscription, SubscriptionPackage

        published = (
            await db.execute(select(func.count()).select_from(StudyLesson).where(StudyLesson.status == "published"))
        ).scalar() or 0
        awaiting = (
            await db.execute(
                select(func.count())
                .select_from(StudyLesson)
                .where(StudyLesson.status.in_(("review", "approved")))
            )
        ).scalar() or 0
        total_lessons = (await db.execute(select(func.count()).select_from(StudyLesson))).scalar() or 0
        assignments = (await db.execute(select(func.count()).select_from(StudyAssignment))).scalar() or 0
        activities = (await db.execute(select(func.count()).select_from(StudyActivity))).scalar() or 0
        broken = (
            await db.execute(
                select(func.count())
                .select_from(StudyActivity)
                .where(StudyActivity.engine == "h5p", StudyActivity.h5p_package_path.is_(None))
            )
        ).scalar() or 0

        usage_rows = (
            await db.execute(
                select(
                    StudyProviderUsage.provider,
                    func.count().label("calls"),
                    func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0).label("cost"),
                ).group_by(StudyProviderUsage.provider)
            )
        ).all()
        provider_usage = [
            {"provider": r.provider, "calls": int(r.calls or 0), "cost_usd": float(r.cost or 0)} for r in usage_rows
        ]

        # Popularity by assignment item references (lesson_id counts) — school-private answers excluded
        asg_rows = (await db.execute(select(StudyAssignment.items_json))).scalars().all()
        popularity: dict[str, int] = {}
        for raw in asg_rows:
            try:
                items = json.loads(raw or "[]")
            except json.JSONDecodeError:
                items = []
            for it in items if isinstance(items, list) else []:
                lid = it.get("lesson_id") or it.get("activity_id")
                if lid is None:
                    continue
                key = f"lesson:{lid}" if it.get("lesson_id") else f"activity:{lid}"
                popularity[key] = popularity.get(key, 0) + 1
        top_content = sorted(
            [{"key": k, "assignments": v} for k, v in popularity.items()],
            key=lambda x: x["assignments"],
            reverse=True,
        )[:20]

        active_il = expired_il = 0
        school_usage = []
        subs = (await db.execute(select(SchoolSubscription))).scalars().all()
        for sub in subs:
            org = await db.get(Organisation, sub.organisation_id)
            if not org:
                continue
            st = await interactive_learning_status(db, org)
            if not st.get("has_option"):
                continue
            if st["mode"] == "open":
                active_il += 1
            elif st["mode"] == "export_only":
                expired_il += 1
            asg_count = (
                await db.execute(
                    select(func.count())
                    .select_from(StudyAssignment)
                    .where(StudyAssignment.organisation_id == org.id)
                )
            ).scalar() or 0
            school_usage.append(
                {
                    "organisation_id": org.id,
                    "name": org.name,
                    "mode": st["mode"],
                    "package_code": st.get("package_code"),
                    "renews_on": st.get("renews_on"),
                    "assignments": int(asg_count),
                }
            )

        # Verified payment revenue only when subscription invoices exist for IL packages
        revenue = {"note": "Uses package option interactive_learning on verified subscriptions; no invented prices.", "active_subscriptions": active_il}

        return {
            "lessons_total": int(total_lessons),
            "lessons_published": int(published),
            "lessons_awaiting_approval": int(awaiting),
            "activities_total": int(activities),
            "broken_h5p_activities": int(broken),
            "interactive_assignments": int(assignments),
            "subscriptions_active": active_il,
            "subscriptions_expired": expired_il,
            "school_usage": school_usage,
            "top_content": top_content,
            "provider_usage": provider_usage,
            "revenue": revenue,
        }

    @router.post("/admin/expiry-reminders")
    async def admin_il_expiry_reminders(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Send 30/15/7 day Interactive Learning renewal emails. Safe to run repeatedly."""
        from app.models import SchoolSubscription, SubscriptionPackage
        from app.core.management_access import _package_options

        today = date.today()
        sent = []
        subs = (await db.execute(select(SchoolSubscription))).scalars().all()
        for sub in subs:
            if sub.status not in ("Active", "Trial") or not sub.renews_on:
                continue
            try:
                renews = date.fromisoformat(str(sub.renews_on)[:10])
            except ValueError:
                continue
            days = (renews - today).days
            if days not in (30, 15, 7):
                continue
            org = await db.get(Organisation, sub.organisation_id)
            if org is None:
                continue
            pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
            opts = _package_options(pkg)
            if "interactive_learning" not in opts:
                continue
            already = (getattr(org, "il_expiry_notified", None) or "").split(",")
            mark = str(days)
            if mark in already:
                continue
            admin = (
                await db.execute(
                    select(User)
                    .join(Membership, Membership.user_id == User.id)
                    .where(
                        Membership.organisation_id == org.id,
                        Membership.role == MembershipRole.school_admin,
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if admin and admin.email:
                send_email(
                    to=admin.email,
                    subject=f"تذكير: اشتراك التعلم التفاعلي ينتهي خلال {days} يوماً",
                    body=(
                        f"اشتراك التعلم التفاعلي لمدرسة {org.name} يتجدد/ينتهي في {sub.renews_on}. "
                        f"بعد الانتهاء يتوقف إنشاء الواجبات التفاعلية الجديدة مع الإبقاء على التقارير التاريخية."
                    ),
                )
                sent.append({"organisation_id": org.id, "days": days, "email": admin.email})
            already.append(mark)
            org.il_expiry_notified = ",".join(
                sorted({x for x in already if x}, key=lambda x: int(x) if x.isdigit() else 0)
            )
        await db.commit()
        return {"sent": sent}

    # ---------- Activity template registry ----------
    @router.get("/templates")
    async def list_activity_templates(
        status: str | None = None,
        category: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        from app.modules.study.template_registry import list_templates

        return await list_templates(db, status=status, category=category)

    @router.post("/templates/seed")
    async def seed_activity_templates(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.template_registry import ensure_templates_seeded

        stats = await ensure_templates_seeded(db)
        await db.commit()
        return stats

    @router.patch("/templates/{template_uid}")
    async def patch_activity_template(
        template_uid: str,
        body: dict[str, Any],
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.template_registry import get_template, template_to_dict

        row = await get_template(db, template_uid)
        if not row:
            raise HTTPException(404, "Template not found")
        if "status" in body and body["status"] in ("active", "archived", "disabled"):
            row.status = str(body["status"])
        if "title_ar" in body and body["title_ar"]:
            row.title_ar = str(body["title_ar"])[:200]
        if "description_ar" in body:
            row.description_ar = str(body["description_ar"] or "") or None
        if "category" in body and body["category"]:
            row.category = str(body["category"])[:120]
        await db.commit()
        await db.refresh(row)
        return template_to_dict(row)

    # ---------- Vocabulary library ----------
    @router.get("/vocabulary")
    async def list_vocabulary(
        q: str | None = None,
        category: str | None = None,
        age_band: str | None = None,
        status: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        stmt = select(StudyVocabularyEntry).order_by(StudyVocabularyEntry.id.desc()).limit(500)
        if q:
            like = f"%{q.strip()}%"
            stmt = stmt.where(
                (StudyVocabularyEntry.word.like(like))
                | (StudyVocabularyEntry.word_vocalised.like(like))
                | (StudyVocabularyEntry.meaning_ar.like(like))
            )
        if category:
            stmt = stmt.where(StudyVocabularyEntry.category == category)
        if age_band:
            stmt = stmt.where(StudyVocabularyEntry.age_band == age_band)
        if status:
            stmt = stmt.where(StudyVocabularyEntry.status == status)
        rows = (await db.execute(stmt)).scalars().all()
        return [_vocab_out(r) for r in rows]

    @router.post("/vocabulary")
    async def create_vocabulary(
        body: dict[str, Any],
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        word = str(body.get("word") or "").strip()
        if not word:
            raise HTTPException(400, "word required")
        sense = str(body.get("sense_key") or f"manual:{word}")
        uid = str(body.get("vocab_uid") or f"vocab-{uuid.uuid4().hex[:16]}")
        row = StudyVocabularyEntry(
            vocab_uid=uid,
            word=word,
            word_vocalised=str(body.get("word_vocalised") or word),
            meaning_ar=str(body.get("meaning_ar") or "") or None,
            example_sentence=str(body.get("example_sentence") or "") or None,
            category=str(body.get("category") or "المفردات"),
            root=str(body.get("root") or "") or None,
            difficulty=str(body.get("difficulty") or "") or None,
            age_band=str(body.get("age_band") or "") or None,
            sense_key=sense,
            status=str(body.get("status") or "draft"),
            image_asset_id=int(body["image_asset_id"]) if body.get("image_asset_id") else None,
            audio_asset_id=int(body["audio_asset_id"]) if body.get("audio_asset_id") else None,
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _vocab_out(row)

    @router.post("/vocabulary/{vocab_id}/status")
    async def vocabulary_status(
        vocab_id: int,
        body: dict[str, Any],
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = (
            await db.execute(select(StudyVocabularyEntry).where(StudyVocabularyEntry.id == vocab_id))
        ).scalar_one_or_none()
        if not row:
            raise HTTPException(404, "Vocabulary entry not found")
        status = str(body.get("status") or "")
        if status not in ("draft", "review", "approved", "archived"):
            raise HTTPException(400, "Invalid status")
        row.status = status
        if status == "approved":
            row.approved_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(row)
        return _vocab_out(row)

    # ---------- Curriculum pilot batch-001 (Run 01) ----------
    @router.post("/import/curriculum-batch")
    async def import_curriculum_batch(
        batch: int = 1,
        dry_run: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        if batch != 1:
            raise HTTPException(400, "Run 01 allows batch=1 only")
        from app.modules.study.curriculum_batch_import import import_batch_001

        try:
            return await import_batch_001(db, dry_run=dry_run, user_id=user.id)
        except FileNotFoundError as e:
            raise HTTPException(400, str(e)) from e
        except ValueError as e:
            raise HTTPException(400, str(e)) from e

    @router.get("/library/inventory")
    async def library_inventory(
        q: str | None = None,
        category_id: str | None = None,
        level_id: str | None = None,
        unit: str | None = None,
        topic: str | None = None,
        primary_skill: str | None = None,
        secondary_skill: str | None = None,
        objective: str | None = None,
        difficulty: str | None = None,
        content_type: str | None = None,
        interaction_type: str | None = None,
        curriculum_ref: str | None = None,
        duration_max: int | None = None,
        audio_availability: str | None = None,
        age_min: int | None = None,
        age_max: int | None = None,
        status: str | None = None,
        limit: int = 500,
        offset: int = 0,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Draft/central Arabic library inventory with full filter set (studio only)."""
        rows = (
            await db.execute(
                select(StudyLesson)
                .where(StudyLesson.external_id.is_not(None))
                .order_by(StudyLesson.external_id.asc())
            )
        ).scalars().all()
        out: list[dict] = []
        qn = (q or "").strip().lower()
        for les in rows:
            meta = _parse_library_meta(les)
            if status and les.status != status:
                continue
            if category_id and meta.get("category_id") != category_id:
                continue
            if level_id and meta.get("level_id") != level_id:
                continue
            if unit and unit not in str(meta.get("unit_ar") or ""):
                continue
            if topic:
                topics = meta.get("topics") or []
                if topic not in topics and topic not in str(meta.get("topic") or ""):
                    continue
            if primary_skill:
                ps = meta.get("primary_skill") or {}
                if primary_skill not in (str(ps.get("id") or ""), str(ps.get("title_ar") or "")):
                    continue
            if secondary_skill:
                secs = meta.get("secondary_skills") or []
                hit = any(
                    secondary_skill in (str(s.get("id") or ""), str(s.get("title_ar") or ""))
                    for s in secs
                    if isinstance(s, dict)
                )
                if not hit:
                    continue
            if objective:
                objs = " ".join(meta.get("objectives_ar") or [])
                if objective not in objs:
                    continue
            if difficulty and meta.get("difficulty") != difficulty and les.difficulty != difficulty:
                continue
            if content_type and meta.get("content_type") != content_type:
                continue
            if interaction_type and meta.get("interaction_type") != interaction_type:
                continue
            if curriculum_ref:
                cref = meta.get("curriculum_reference") or {}
                blob = json.dumps(cref, ensure_ascii=False)
                if curriculum_ref not in blob:
                    continue
            if duration_max is not None:
                mins = meta.get("estimated_minutes") or les.estimated_minutes or 0
                if int(mins or 0) > duration_max:
                    continue
            if audio_availability and meta.get("audio_availability") != audio_availability:
                continue
            if age_min is not None and meta.get("age_min") is not None and int(meta["age_min"]) > age_min:
                # filter: content age_min must be <= requested age_min? Use overlap:
                pass
            if age_min is not None and meta.get("age_max") is not None and int(meta["age_max"]) < age_min:
                continue
            if age_max is not None and meta.get("age_min") is not None and int(meta["age_min"]) > age_max:
                continue
            if qn:
                hay = " ".join(
                    [
                        str(les.title or ""),
                        str(les.description or ""),
                        str(meta.get("instruction_ar") or ""),
                        " ".join(meta.get("keywords_ar") or []),
                        " ".join(meta.get("objectives_ar") or []),
                        str(meta.get("unit_ar") or ""),
                    ]
                ).lower()
                if qn not in hay:
                    continue
            card = _lesson_out(les)
            card["media"] = {
                "recording_jobs": len(meta.get("recording_jobs") or []),
                "image_jobs": len(meta.get("image_jobs") or []),
                "audio_availability": meta.get("audio_availability"),
            }
            out.append(card)
        total = len(out)
        # Studio bulk select/review needs the full MAD-AR set in one page (≈150+)
        page = out[offset : offset + max(1, min(limit, 500))]
        return {"total": total, "offset": offset, "limit": min(limit, 500), "items": page}

    @router.get("/library/recording-queue")
    async def library_recording_queue(
        user: User = Depends(require_study_admin),
    ) -> dict:
        import json
        from pathlib import Path

        from app.modules.study.curriculum_batch_import import load_recording_queue
        from app.modules.study.recording_letter_cue import filter_human_letter_cue_jobs

        # Prefer synced human letter cue (isolated + continuous-with-letter-demos).
        cue_path = Path(
            "/www/madrasti/content/exports/audit-corrections/HUMAN_LETTER_RECORDING_CUE.json"
        )
        if cue_path.is_file():
            try:
                cue = json.loads(cue_path.read_text(encoding="utf-8"))
                jobs = list(cue.get("jobs") or [])
                return {
                    "status": "human_letter_cue",
                    "jobs": jobs,
                    "filtered": "human_letter_cue_both_types",
                    "job_count": len(jobs),
                    "isolated_count": cue.get("isolated_count"),
                    "continuous_count": cue.get("continuous_count"),
                    "policy_ar": cue.get("policy_ar")
                    or "حروف/مقاطع قصيرة، أو نصوص تحتوي أمثلة حروف — بدون كلمات كاملة.",
                    "generated_at": cue.get("generated_at"),
                }
            except (OSError, json.JSONDecodeError):
                pass

        raw = load_recording_queue()
        jobs = filter_human_letter_cue_jobs(list(raw.get("jobs") or []))
        return {
            **raw,
            "jobs": jobs,
            "filtered": "human_letter_cue_only",
            "job_count": len(jobs),
            "policy_ar": "حروف/مقاطع قصيرة مشكّلة فقط (مثل بَ / بَا / بَلْ) أو نص يحتويها؛ بدون كلمات كاملة.",
        }

    @router.get("/library/image-queue")
    async def library_image_queue(
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.curriculum_batch_import import load_image_queue, resolve_pack_root

        queue = load_image_queue()
        jobs = queue.get("jobs") or []
        pending = [j for j in jobs if str(j.get("status") or "") in ("not_generated", "pending", "")]
        n = len(pending)
        unit = float(estimate_image_cost_usd(1))
        provider = provider_clients.active_image_provider()
        return {
            **queue,
            "provider": provider,
            "pending_count": n,
            "estimate": {
                "jobs": n,
                "assumed_unit_usd": unit,
                "estimate_usd": round(n * unit, 2),
                "provider": provider,
                "model": settings.study_xai_image_model if provider == "grok" else settings.study_recraft_model,
                "note": "Estimate only — requires STUDY_PAID_GENERATION_ENABLED + Grok key + budget_approved.",
            },
            "pack_root": str(resolve_pack_root()),
        }

    @router.post("/library/image-queue/generate")
    async def library_image_queue_generate(
        body: ImageQueueGenerateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Generate batch-01 educational illustrations via Grok (preferred) / Recraft."""
        from app.modules.study.curriculum_batch_import import load_image_queue, resolve_pack_root

        if not paid_generation_on():
            raise HTTPException(403, "Paid generation disabled")
        if not body.budget_approved and not body.dry_run:
            raise HTTPException(400, "يلزم اعتماد الميزانية قبل التوليد المدفوع")

        provider = provider_clients.active_image_provider()
        if provider == "grok" and not provider_clients.xai_api_key():
            raise HTTPException(400, "xAI / Grok API key missing (STUDY_XAI_API_KEY)")
        if provider == "recraft" and not (settings.study_recraft_api_key or "").strip():
            raise HTTPException(400, "Recraft API key missing")

        pack_root = resolve_pack_root()
        queue_path = pack_root / "image-queue-batch-001.json"
        queue = load_image_queue()
        jobs: list[dict[str, Any]] = list(queue.get("jobs") or [])

        selected: list[dict[str, Any]] = []
        id_set = set(body.job_ids or [])
        for job in jobs:
            st = str(job.get("status") or "")
            if st not in ("not_generated", "pending", ""):
                continue
            if body.required_only and not job.get("required"):
                continue
            if id_set and str(job.get("id")) not in id_set:
                continue
            selected.append(job)
        if body.limit:
            selected = selected[: body.limit]

        est = estimate_image_cost_usd(len(selected))
        if body.dry_run:
            return {
                "dry_run": True,
                "provider": provider,
                "selected": len(selected),
                "estimated_cost_usd": float(est),
                "job_ids": [j.get("id") for j in selected],
            }

        spent = Decimal("0")
        total_spent = (
            await db.execute(select(func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0)))
        ).scalar() or 0
        budget = Decimal(str(settings.study_generation_budget_usd or 0))
        if budget > 0 and Decimal(str(total_spent)) + est > budget:
            raise HTTPException(
                400,
                f"Budget exceeded: spent={total_spent} + estimate={est} > budget={budget}",
            )

        results: list[dict[str, Any]] = []
        by_id = {str(j.get("id")): j for j in jobs}
        for job in selected:
            jid = str(job.get("id"))
            brief = str(job.get("brief_ar") or "")
            aspect = str(job.get("aspect_ratio") or "4:3")
            prompt = provider_clients.educational_illustration_prompt(brief, aspect_ratio=aspect)
            try:
                data = await provider_clients.generate_study_image(
                    prompt=prompt,
                    aspect_ratio=aspect if aspect else None,
                )
                raw = await provider_clients.extract_image_bytes(data)
            except Exception as e:
                by_id[jid]["status"] = "failed"
                by_id[jid]["error"] = str(e)[:300]
                results.append({"id": jid, "ok": False, "error": str(e)[:300]})
                continue

            cost = estimate_image_cost_usd(1)
            spent += cost
            src = str(data.get("_provider") or provider)
            model_name = str(
                data.get("_model")
                or (settings.study_xai_image_model if src == "grok" else settings.study_recraft_model)
            )
            asset, _ = await persist_asset_bytes(
                db,
                data=raw,
                name_ar=f"{job.get('activity_title_ar') or jid} — {jid}",
                category="رسوم الدفعة 01",
                kind="illustration",
                tags=[str(job.get("activity_id") or ""), jid, src, "batch-001"],
                keywords_ar=brief,
                source=src,
                source_url=None,
                licence=f"{src}_generated",
                copyright_notice=f"Generated for Madrasti curriculum pilot via {src}",
                mime_type="image/png",
                ext=".png",
                user_id=user.id,
                generation_cost_usd=float(cost),
            )
            db.add(
                StudyProviderUsage(
                    provider=src,
                    operation="batch01_illustration",
                    model=model_name,
                    images=1,
                    cost_usd=cost,
                    meta_json=json.dumps(
                        {"job_id": jid, "activity_id": job.get("activity_id"), "aspect": aspect},
                        ensure_ascii=False,
                    ),
                )
            )
            by_id[jid]["status"] = "generated"
            by_id[jid]["source"] = src
            by_id[jid]["copyright_status"] = "generated_internal"
            by_id[jid]["asset_id"] = asset.id
            by_id[jid]["public_url"] = asset.public_url
            by_id[jid]["alt_text_ar"] = brief[:120] or None
            results.append(
                {
                    "id": jid,
                    "ok": True,
                    "asset_id": asset.id,
                    "url": asset.public_url,
                    "cost_usd": float(cost),
                    "provider": src,
                }
            )

        # jobs mutated in place via by_id aliases
        queue["jobs"] = jobs
        done = sum(1 for j in jobs if str(j.get("status")) == "generated")
        failed = sum(1 for j in jobs if str(j.get("status")) == "failed")
        pending = sum(1 for j in jobs if str(j.get("status")) in ("not_generated", "pending", ""))
        queue["status"] = (
            "generated"
            if pending == 0 and failed == 0
            else ("partial" if done else queue.get("status") or "briefs_only_not_generated")
        )
        queue["generated_at"] = _now().isoformat()
        queue["provider"] = provider
        queue_path.write_text(json.dumps(queue, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        await db.commit()
        return {
            "provider": provider,
            "selected": len(selected),
            "ok": sum(1 for r in results if r.get("ok")),
            "failed": sum(1 for r in results if not r.get("ok")),
            "estimated_cost_usd": float(est),
            "actual_cost_usd": float(spent),
            "results": results,
            "queue_status": queue["status"],
        }

    @router.patch("/lessons/{lesson_id}/approvals")
    async def patch_lesson_approvals(
        lesson_id: int,
        linguistic_approved: bool | None = None,
        educational_approved: bool | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(404, "Lesson not found")
        if linguistic_approved is not None:
            lesson.linguistic_approved = linguistic_approved
        if educational_approved is not None:
            lesson.educational_approved = educational_approved
        await db.commit()
        await db.refresh(lesson)
        return _lesson_out(lesson)

    @router.patch("/lessons/{lesson_id}/media-approval")
    async def patch_lesson_media_approval(
        lesson_id: int,
        approved: bool,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Human media (images) approval flag — stored in library_meta.review_gates.media."""
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(404, "Lesson not found")
        try:
            meta = json.loads(getattr(lesson, "library_meta_json", None) or "{}")
        except json.JSONDecodeError:
            meta = {}
        if not isinstance(meta, dict):
            meta = {}
        gates = meta.get("review_gates") if isinstance(meta.get("review_gates"), dict) else {}
        gates["media"] = "approved" if approved else "pending"
        meta["review_gates"] = gates
        meta["media_approved_by"] = str(getattr(user, "id", "") or "")
        meta["media_approved_at"] = _now().isoformat()
        lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)
        await db.commit()
        await db.refresh(lesson)
        return _lesson_out(lesson)

    # ---------- Seed pack import ----------
    @router.post("/import/template-seed")
    async def import_template_seed(
        pack_path: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.seed_pack_import import import_template_seed_pack

        # .../apps/api/app/modules/study/__init__.py → parents[5] = repo root
        root = Path(__file__).resolve().parents[5]
        api_root = Path(__file__).resolve().parents[3]
        candidates = []
        if pack_path:
            candidates.append(Path(pack_path))
        candidates.extend(
            [
                root / "_tmp_template_seed",
                Path(r"C:\Madrasti\_tmp_template_seed"),
                api_root / "uploads" / "study" / "seed_packs" / "template_v1",
            ]
        )
        pack = next((p for p in candidates if p.is_dir() and (p / "templates.json").is_file()), None)
        if not pack:
            raise HTTPException(400, "Seed pack not found. Place extracted pack at _tmp_template_seed")
        uploads_root = Path(__file__).resolve().parents[3] / "uploads"
        result = await import_template_seed_pack(
            db,
            pack,
            uploads_root=uploads_root,
            created_by_user_id=user.id,
        )
        return result

    # ---------- Visual teaching templates ----------
    @router.get("/visual-templates")
    async def list_visual_teaching_templates(
        status: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> list[dict]:
        from app.modules.study.visual_teaching import list_visual_templates

        return await list_visual_templates(db, status=status)

    @router.get("/grammar-roles")
    async def get_grammar_roles(user: User = Depends(require_study_access)) -> dict:
        from app.modules.study.grammar_roles import roles_catalog

        return roles_catalog()

    @router.post("/visual-templates/seed")
    async def seed_visual_templates(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.visual_teaching import ensure_visual_templates_seeded

        stats = await ensure_visual_templates_seeded(db)
        await db.commit()
        return stats

    @router.post("/import/visual-teaching")
    async def import_visual_teaching(
        pack_path: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.visual_teaching import import_visual_teaching_pack

        root = Path(__file__).resolve().parents[5]
        api_root = Path(__file__).resolve().parents[3]
        candidates = []
        if pack_path:
            candidates.append(Path(pack_path))
        candidates.extend(
            [
                root / "_tmp_visual_templates",
                Path(r"C:\Madrasti\_tmp_visual_templates"),
                api_root / "uploads" / "study" / "seed_packs" / "visual_teaching_v1",
            ]
        )
        pack = next((p for p in candidates if p.is_dir() and (p / "examples.json").is_file()), None)
        if not pack:
            raise HTTPException(400, "Visual teaching pack not found at _tmp_visual_templates")
        uploads_root = api_root / "uploads"
        return await import_visual_teaching_pack(
            db,
            pack,
            uploads_root=uploads_root,
            created_by_user_id=user.id,
        )

    # ---------- Media completion ----------
    def _media_pack_dir(pack_path: str | None = None) -> Path:
        root = Path(__file__).resolve().parents[5]
        api_root = Path(__file__).resolve().parents[3]
        candidates: list[Path] = []
        if pack_path:
            candidates.append(Path(pack_path))
        candidates.extend(
            [
                root / "_tmp_media_completion",
                Path(r"C:\Madrasti\_tmp_media_completion"),
                api_root / "uploads" / "study" / "seed_packs" / "media_completion_v1",
            ]
        )
        pack = next(
            (p for p in candidates if p.is_dir() and (p / "image_mapping.json").is_file()),
            None,
        )
        if not pack:
            raise HTTPException(400, "Media completion pack not found (_tmp_media_completion)")
        return pack

    @router.get("/media-completion/report")
    async def media_completion_report_route(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_completion import media_completion_report

        return await media_completion_report(db)

    @router.get("/lessons-completion/report")
    async def lessons_completion_report(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """اكتمال الدروس التعليمية — visual wrap + games + audio gaps (no invented content)."""
        from app.modules.study.visual_migrate import lesson_completion_row

        lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
        rows = []
        for les in lessons:
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == les.id,
                        StudyLessonVersion.version == les.current_version,
                    )
                )
            ).scalar_one_or_none()
            content = json.loads(ver.content_json) if ver and ver.content_json else {}
            pages = content.get("pages") or []
            acts = (
                await db.execute(
                    select(StudyActivity).where(
                        StudyActivity.lesson_id == les.id,
                        StudyActivity.lesson_version == les.current_version,
                    )
                )
            ).scalars().all()
            # Required audio ≈ pages with text + vocabulary-like sentences (estimate only)
            audio_required = sum(
                1
                for p in pages
                if isinstance(p, dict) and str(p.get("sentence") or p.get("text") or "").strip()
            )
            linked = sum(1 for p in pages if isinstance(p, dict) and p.get("audio"))
            rows.append(
                lesson_completion_row(
                    lesson=les,
                    content=content,
                    activities=list(acts),
                    audio_required=audio_required,
                    audio_linked=linked,
                    audio_approved=linked,  # linked audio assumed pending human approval unless flagged
                )
            )
        return {
            "lessons": rows,
            "totals": {
                "lessons": len(rows),
                "visual_wrapped": sum(1 for r in rows if r["visual_templates"]),
                "technically_complete": sum(1 for r in rows if r["technically_complete"]),
                "awaiting_audio": sum(1 for r in rows if r["awaiting_audio_approval"]),
                "recording_ready": sum(1 for r in rows if r["recording_ready"]),
            },
            "notes": [
                "لا توليد صور أو نصوص جديدة في هذا التقرير.",
                "الصوت المعتمد يتطلب مراجعة بشرية في مختبر النطق.",
            ],
        }

    @router.post("/lessons-completion/migrate-visual")
    async def migrate_visual_teaching(
        dry_run: bool = False,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Wrap existing demo lessons into visual teaching templates — presentation only."""
        from app.modules.study.visual_migrate import migrate_all_demo_lessons

        return await migrate_all_demo_lessons(db, dry_run=dry_run)

    @router.get("/media-completion/image-guide")
    async def media_image_guide(user: User = Depends(require_study_access)) -> dict:
        from app.modules.study.image_optimize import IMAGE_SIZE_GUIDE

        return {"roles": IMAGE_SIZE_GUIDE}

    @router.post("/media-completion/import")
    async def media_completion_import(
        pack_path: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_completion import import_media_pack_images

        pack = _media_pack_dir(pack_path)
        result = await import_media_pack_images(db, pack, user_id=user.id)
        await db.commit()
        return result

    @router.post("/media-completion/apply")
    async def media_completion_apply(
        pack_path: str | None = None,
        only_missing: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_completion import apply_image_mappings

        pack = _media_pack_dir(pack_path)
        return await apply_image_mappings(db, pack, only_missing=only_missing, user_id=user.id)

    @router.get("/media-completion/reuse")
    async def media_reuse_search(
        q: str | None = None,
        category: str | None = None,
        concept: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_reuse import find_reusable_images

        items = await find_reusable_images(db, query=q, category=category, concept=concept)
        return {"items": items}

    def _lesson_images_pack_dir(pack_path: str | None = None) -> Path:
        root = Path(__file__).resolve().parents[5]
        api_root = Path(__file__).resolve().parents[3]
        candidates: list[Path] = []
        if pack_path:
            candidates.append(Path(pack_path))
        candidates.extend(
            [
                root / "_tmp_lesson_images",
                Path(r"C:\Madrasti\_tmp_lesson_images"),
                api_root / "uploads" / "study" / "seed_packs" / "lesson_images_v1",
            ]
        )
        pack = next(
            (p for p in candidates if p.is_dir() and (p / "image_mapping.json").is_file()),
            None,
        )
        if not pack:
            raise HTTPException(400, "Lesson images pack not found (_tmp_lesson_images)")
        return pack

    @router.post("/media-completion/import-lesson-covers")
    async def import_lesson_covers(
        pack_path: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_completion import import_lesson_cover_pack

        pack = _lesson_images_pack_dir(pack_path)
        result = await import_lesson_cover_pack(db, pack, user_id=user.id)
        await db.commit()
        return result

    @router.post("/media-completion/apply-lesson-covers")
    async def apply_lesson_covers(
        pack_path: str | None = None,
        only_missing: bool = True,
        update_draft_covers: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.media_completion import apply_lesson_cover_candidates

        pack = _lesson_images_pack_dir(pack_path)
        return await apply_lesson_cover_candidates(
            db,
            pack,
            only_missing=only_missing,
            update_draft_covers=update_draft_covers,
            user_id=user.id,
        )

    register_asset_routes(router)
    register_audio_routes(router)
    register_recorder_routes(router)
    register_recording_scripts_admin(router)
    register_library_register_routes(router)
    register_character_routes(router)
    register_school_routes(router)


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
    tags = []
    if r.tags_json:
        try:
            tags = json.loads(r.tags_json)
        except json.JSONDecodeError:
            tags = []
    return {
        "id": r.id,
        "slug": r.slug,
        "title": r.title,
        "description": r.description,
        "age_band": r.age_band,
        "category": r.category,
        "proficiency": r.proficiency,
        "difficulty": r.difficulty,
        "estimated_minutes": r.estimated_minutes,
        "tags": tags if isinstance(tags, list) else [],
        "status": r.status,
        "school_distributed": bool(getattr(r, "school_distributed", False)),
        "external_id": getattr(r, "external_id", None),
        "external_revision": getattr(r, "external_revision", None),
        "linguistic_approved": bool(getattr(r, "linguistic_approved", False)),
        "educational_approved": bool(getattr(r, "educational_approved", False)),
        "library_meta": _parse_library_meta(r),
        "current_version": r.current_version,
        "cover_url": r.cover_url,
        "curriculum_entry_id": r.curriculum_entry_id,
        "published_at": r.published_at.isoformat() if r.published_at else None,
    }


def _media_gate_approved(r: StudyLesson) -> bool:
    """True when a human set review_gates.media = approved on the lesson."""
    meta = _parse_library_meta(r)
    gates = meta.get("review_gates") if isinstance(meta, dict) else None
    return isinstance(gates, dict) and str(gates.get("media") or "") == "approved"


def _parse_library_meta(r: StudyLesson) -> dict:
    raw = getattr(r, "library_meta_json", None)
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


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


def _vocab_out(r: StudyVocabularyEntry) -> dict:
    return {
        "id": r.id,
        "vocab_uid": r.vocab_uid,
        "word": r.word,
        "word_vocalised": r.word_vocalised,
        "meaning_ar": r.meaning_ar,
        "example_sentence": r.example_sentence,
        "category": r.category,
        "root": r.root,
        "singular": r.singular,
        "plural": r.plural,
        "difficulty": r.difficulty,
        "age_band": r.age_band,
        "image_asset_id": r.image_asset_id,
        "audio_asset_id": r.audio_asset_id,
        "sense_key": r.sense_key,
        "status": r.status,
        "usage_count": r.usage_count,
        "approved_at": r.approved_at.isoformat() if r.approved_at else None,
    }


def _activity_out(a: StudyActivity) -> dict:
    try:
        payload = json.loads(a.payload_json or "{}")
    except json.JSONDecodeError:
        payload = {}
    payload = absolutize_payload_media(payload)
    return {
        "id": a.id,
        "title": a.title,
        "description": a.description,
        "activity_type": a.activity_type,
        "engine": a.engine,
        "payload": payload,
        "h5p_package_path": a.h5p_package_path,
        "max_score": a.max_score,
        "sequence": a.sequence,
        "lesson_version": a.lesson_version,
        "standalone_available": bool(getattr(a, "standalone_available", False)),
        "depends_on_lesson": bool(getattr(a, "depends_on_lesson", True)),
        "estimated_minutes": getattr(a, "estimated_minutes", None),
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

    def _format_line(k: str, v: str) -> str:
        raw = "" if v is None else str(v)
        if any(ch in raw for ch in (' ', "#", '"', "'", "=")):
            return f'{k}="{raw.replace(chr(34), "")}"'
        return f"{k}={raw}"

    def _upsert_env_file(path: Path, patch: dict[str, str], *, rewrite_all: bool) -> None:
        if rewrite_all:
            existing: dict[str, str] = {}
            if path.exists():
                for line in path.read_text(encoding="utf-8").splitlines():
                    if "=" in line and not line.strip().startswith("#"):
                        k, _, v = line.partition("=")
                        val = v.strip()
                        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
                            val = val[1:-1]
                        existing[k.strip()] = val
            existing.update(patch)
            path.write_text("\n".join(_format_line(k, v) for k, v in existing.items()) + "\n", encoding="utf-8")
            return

        # Preserve comments/order in main .env — only upsert matching keys.
        lines: list[str] = []
        seen: set[str] = set()
        if path.exists():
            for line in path.read_text(encoding="utf-8").splitlines():
                if "=" in line and not line.strip().startswith("#"):
                    k, _, _ = line.partition("=")
                    key = k.strip()
                    if key in patch:
                        lines.append(_format_line(key, patch[key]))
                        seen.add(key)
                        continue
                lines.append(line)
        for k, v in patch.items():
            if k not in seen:
                lines.append(_format_line(k, v))
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")

    local_path = Path(__file__).resolve().parents[3] / ".env.study.local"
    _upsert_env_file(local_path, updates, rewrite_all=True)

    # Mirror ElevenLabs/TTS keys into systemd EnvironmentFile without rewriting unrelated keys.
    main_path = Path(__file__).resolve().parents[3] / ".env"
    mirror = {
        k: v
        for k, v in updates.items()
        if k.startswith("STUDY_ELEVENLABS_") or k == "STUDY_TTS_PROVIDER"
    }
    if mirror and main_path.exists():
        _upsert_env_file(main_path, mirror, rewrite_all=False)


register_module(
    ModuleSpec(
        code="study",
        name="Interactive Learning",
        description="AI Learning Studio, curriculum, lessons, H5P player, school distribution",
        default_enabled=True,
        register=register,
    )
)
