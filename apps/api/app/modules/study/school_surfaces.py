"""School-facing Interactive Learning APIs (library, curriculum, homework builder, tracking).

Studio AI generation remains allowlist-only. These routes require:
STUDY_MODULE_ENABLED + STUDY_SCHOOL_SURFACES_ENABLED + interactive_learning package option.
"""

from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, get_db
from app.core.management_access import interactive_learning_status
from app.models import (
    ClassGroup,
    Enrollment,
    MembershipRole,
    StudentProfile,
    User,
)
from app.models.learning import AppNotification, HomeworkAssignment, HomeworkSubmission
from app.models.study import (
    StudyActivity,
    StudyAssignment,
    StudyAttempt,
    StudyItemProgress,
    StudyLesson,
    StudyLessonVersion,
    StudySchoolCurriculum,
)
from app.modules.study.access import (
    require_school_study_access,
    school_role_for,
    school_surfaces_on,
    study_module_on,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _loads(raw: str | None, default: Any = None) -> Any:
    if not raw:
        return default if default is not None else []
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return default if default is not None else []


NEW_LESSON_DAYS = 14  # a lesson counts as "new" this long after it was published or last updated


def _library_card(
    lesson: StudyLesson,
    *,
    activities: list[StudyActivity] | None = None,
    page_count: int | None = None,
) -> dict:
    tags = _loads(lesson.tags_json, [])
    acts = activities or []
    _stamps = [d for d in (getattr(lesson, "updated_at", None), lesson.published_at) if d]
    _ref = (
        max((d if d.tzinfo else d.replace(tzinfo=timezone.utc)) for d in _stamps) if _stamps else None
    )
    is_new = bool(_ref and (datetime.now(timezone.utc) - _ref).days < NEW_LESSON_DAYS)
    return {
        "id": lesson.id,
        "kind": "lesson",
        "is_new": is_new,
        "updated_at": _ref.isoformat() if _ref else None,
        "title": lesson.title,
        "description": lesson.description,
        "cover_url": lesson.cover_url,
        "category": lesson.category,
        "age_band": lesson.age_band,
        "proficiency": lesson.proficiency,
        "difficulty": lesson.difficulty,
        "estimated_minutes": lesson.estimated_minutes,
        "tags": tags if isinstance(tags, list) else [],
        "status": lesson.status,
        "current_version": lesson.current_version,
        "published_at": lesson.published_at.isoformat() if lesson.published_at else None,
        "page_count": page_count if page_count is not None else None,
        "activity_count": len(acts),
        # Only independently reusable games — never treat lesson-dependent activities as separate lessons
        "standalone_activities": [
            {
                "id": a.id,
                "title": a.title,
                "activity_type": a.activity_type,
                "engine": a.engine,
                "depends_on_lesson": bool(a.depends_on_lesson),
                "availability": "قابل للاستخدام المستقل" if a.standalone_available else "مرتبط بالدرس",
                "lesson_id": a.lesson_id,
                "lesson_title": lesson.title,
                "lesson_version": a.lesson_version,
                "estimated_minutes": a.estimated_minutes,
                "max_score": a.max_score,
            }
            for a in acts
            if a.standalone_available
        ],
    }


class CurriculumLessonIn(BaseModel):
    lesson_id: int
    action: Literal["add", "remove"] = "add"
    curriculum_id: int | None = None


class CurriculumIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    academic_year: str | None = None
    age_band: str | None = None
    class_group_id: int | None = None
    items: list[dict[str, Any]] = Field(default_factory=list)
    weeks: list[dict[str, Any]] | None = None


class HomeworkItemIn(BaseModel):
    key: str | None = None
    kind: Literal["lesson", "activity", "custom_written", "custom_upload"] = "lesson"
    lesson_id: int | None = None
    activity_id: int | None = None
    lesson_version: int | None = None
    required: bool = True
    title: str = Field(min_length=1, max_length=300)
    instructions: str | None = None


class InteractiveHomeworkIn(BaseModel):
    organisation_id: int | None = None
    class_group_id: int
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    instructions: str | None = None
    due_on: date | None = None
    release_at: datetime | None = None
    attempt_limit: int | None = Field(default=None, ge=1, le=20)
    status: Literal["Draft", "Published"] = "Draft"
    student_ids: list[int] | None = None
    items: list[HomeworkItemIn] = Field(default_factory=list)
    submission_type: Literal["file", "none"] = "none"
    attachments: list[dict[str, Any]] | None = None


class ItemProgressIn(BaseModel):
    item_key: str
    status: Literal["not_started", "in_progress", "completed"] = "in_progress"
    score: int | None = None
    max_score: int | None = None
    result: dict[str, Any] | None = None


def register_school_routes(router: APIRouter) -> None:
    @router.get("/school/status")
    async def school_study_status(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if not study_module_on():
            return {"module_enabled": False, "school_surfaces_enabled": False, "mode": "locked"}
        # Allow status probe without full entitlement so lock/upsell UI can render.
        from app.modules.study.access import resolve_school_org

        try:
            org = await resolve_school_org(db, user, organisation_id)
        except HTTPException as e:
            return {
                "module_enabled": study_module_on(),
                "school_surfaces_enabled": school_surfaces_on(),
                "mode": "locked",
                "detail": e.detail,
            }
        status = await interactive_learning_status(db, org)
        role = school_role_for(user, org.id)
        return {
            "module_enabled": True,
            "school_surfaces_enabled": school_surfaces_on(),
            "organisation_id": org.id,
            "organisation_name": org.name,
            "role": role.value if role else None,
            **status,
            "can_assign": status["mode"] == "open" and school_surfaces_on(),
            "can_view_reports": status["mode"] in ("open", "export_only") and school_surfaces_on(),
        }

    async def _curriculum_ids(db: AsyncSession, org_id: int) -> set[int]:
        ids: set[int] = set()
        rows = (
            await db.execute(
                select(StudySchoolCurriculum).where(StudySchoolCurriculum.organisation_id == org_id)
            )
        ).scalars().all()
        for crow in rows:
            for item in _loads(crow.lesson_ids_json, []):
                try:
                    if isinstance(item, dict) and item.get("lesson_id"):
                        ids.add(int(item["lesson_id"]))
                    elif isinstance(item, int):
                        ids.add(item)
                except (TypeError, ValueError):
                    pass
        return ids

    @router.get("/school/library")
    async def school_library(
        organisation_id: int | None = None,
        category: str | None = None,
        age_band: str | None = None,
        difficulty: str | None = None,
        activity_type: str | None = None,
        q: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await require_school_study_access(
            db=db, user=user, organisation_id=organisation_id, allow_export=True
        )
        if status["mode"] == "export_only":
            # Browse still allowed for historical planning; assignment blocked elsewhere.
            pass
        # Teachers only see published lessons explicitly distributed to schools —
        # never the full studio/demo catalog.
        stmt = select(StudyLesson).where(
            StudyLesson.status == "published",
            StudyLesson.school_distributed.is_(True),
        )
        if category:
            stmt = stmt.where(StudyLesson.category == category)
        if age_band:
            stmt = stmt.where(StudyLesson.age_band == age_band)
        if difficulty:
            stmt = stmt.where(StudyLesson.difficulty == difficulty)
        if q:
            like = f"%{q.strip()}%"
            stmt = stmt.where(StudyLesson.title.like(like))
        lessons = (await db.execute(stmt.order_by(StudyLesson.id.desc()).limit(200))).scalars().all()
        out = []
        from app.modules.study.access import is_tech_demo_lesson, lesson_visible_to_schools

        # Also allow lessons listed on this school's curriculum (even if flag lagging),
        # but never tech demos / drafts.
        curriculum_ids: set[int] = set()
        cur_rows = (
            await db.execute(
                select(StudySchoolCurriculum).where(StudySchoolCurriculum.organisation_id == org.id)
            )
        ).scalars().all()
        for crow in cur_rows:
            for item in _loads(crow.lesson_ids_json, []):
                if isinstance(item, dict) and item.get("lesson_id"):
                    try:
                        curriculum_ids.add(int(item["lesson_id"]))
                    except (TypeError, ValueError):
                        pass
                elif isinstance(item, int):
                    curriculum_ids.add(item)

        # Teachers only see what the school admin approved into the school curriculum.
        if school_role_for(user, org.id) == MembershipRole.teacher:
            lessons = [x for x in lessons if x.id in curriculum_ids]

        seen: set[int] = set()
        for lesson in lessons:
            if not lesson_visible_to_schools(lesson):
                continue
            seen.add(lesson.id)
            acts = (
                await db.execute(
                    select(StudyActivity)
                    .where(StudyActivity.lesson_id == lesson.id)
                    .order_by(StudyActivity.sequence, StudyActivity.id)
                )
            ).scalars().all()
            if activity_type and not any(a.activity_type == activity_type for a in acts):
                continue
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == lesson.id,
                        StudyLessonVersion.version == lesson.current_version,
                    )
                )
            ).scalar_one_or_none()
            content = _loads(ver.content_json if ver else None, {})
            page_count = len(content.get("pages") or []) if isinstance(content, dict) else 0
            out.append(_library_card(lesson, activities=list(acts), page_count=page_count))

        # Curriculum-only extras (published + distributed preferred; skip demos)
        missing = [lid for lid in curriculum_ids if lid not in seen]
        if missing:
            extra = (
                await db.execute(select(StudyLesson).where(StudyLesson.id.in_(missing)))
            ).scalars().all()
            for lesson in extra:
                if lesson.status != "published" or is_tech_demo_lesson(slug=lesson.slug, title=lesson.title):
                    continue
                acts = (
                    await db.execute(
                        select(StudyActivity)
                        .where(StudyActivity.lesson_id == lesson.id)
                        .order_by(StudyActivity.sequence, StudyActivity.id)
                    )
                ).scalars().all()
                ver = (
                    await db.execute(
                        select(StudyLessonVersion).where(
                            StudyLessonVersion.lesson_id == lesson.id,
                            StudyLessonVersion.version == lesson.current_version,
                        )
                    )
                ).scalar_one_or_none()
                content = _loads(ver.content_json if ver else None, {})
                page_count = len(content.get("pages") or []) if isinstance(content, dict) else 0
                out.append(_library_card(lesson, activities=list(acts), page_count=page_count))

        for card in out:
            card["in_curriculum"] = int(card["id"]) in curriculum_ids
        return {
            "organisation_id": org.id,
            "mode": status["mode"],
            "items": out,
            "note": "فقط الدروس المنشورة والموزّعة على المدارس — ليست مكتبة الاستوديو الكاملة",
        }

    @router.get("/school/games")
    async def school_games_library(
        organisation_id: int | None = None,
        activity_type: str | None = None,
        q: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Standalone reusable games only — not lesson-dependent activities."""
        org, status = await require_school_study_access(
            db=db, user=user, organisation_id=organisation_id, allow_export=True
        )
        from app.modules.study.access import is_tech_demo_lesson, lesson_visible_to_schools

        stmt = (
            select(StudyActivity, StudyLesson)
            .join(StudyLesson, StudyLesson.id == StudyActivity.lesson_id)
            .where(
                StudyLesson.status == "published",
                StudyLesson.school_distributed.is_(True),
                StudyActivity.standalone_available.is_(True),
            )
            .order_by(StudyActivity.id.desc())
            .limit(200)
        )
        rows = (await db.execute(stmt)).all()
        items = []
        for act, lesson in rows:
            if not lesson_visible_to_schools(lesson):
                continue
            if is_tech_demo_lesson(slug=lesson.slug, title=lesson.title):
                continue
            if activity_type and act.activity_type != activity_type:
                continue
            if q and q.strip() not in (act.title or "") and q.strip() not in (lesson.title or ""):
                continue
            items.append(
                {
                    "id": act.id,
                    "kind": "activity",
                    "title": act.title,
                    "activity_type": act.activity_type,
                    "engine": act.engine,
                    "availability": "قابل للاستخدام المستقل",
                    "depends_on_lesson": bool(act.depends_on_lesson),
                    "lesson_id": lesson.id,
                    "lesson_title": lesson.title,
                    "lesson_version": act.lesson_version or lesson.current_version,
                    "cover_url": lesson.cover_url,
                    "age_band": lesson.age_band,
                    "category": lesson.category,
                    "estimated_minutes": act.estimated_minutes,
                    "max_score": act.max_score,
                    "context_required": bool(act.depends_on_lesson),
                }
            )
        return {"organisation_id": org.id, "mode": status["mode"], "items": items}

    @router.get("/school/library/{lesson_id}")
    async def school_library_lesson(
        lesson_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _status = await require_school_study_access(
            db=db, user=user, organisation_id=organisation_id, allow_export=True
        )
        lesson = await db.get(StudyLesson, lesson_id)
        from app.modules.study.access import lesson_visible_to_schools

        if not lesson_visible_to_schools(lesson):
            raise HTTPException(status_code=404, detail="Published lesson not found")
        if school_role_for(user, org.id) == MembershipRole.teacher and lesson.id not in await _curriculum_ids(db, org.id):
            raise HTTPException(status_code=404, detail="هذا الدرس ليس ضمن منهج المدرسة")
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
        content = _loads(ver.content_json if ver else None, {})
        return {
            "organisation_id": org.id,
            **_library_card(lesson, activities=list(acts)),
            "objectives": ver.objectives if ver else None,
            "content": content,
            "activities": [
                {
                    "id": a.id,
                    "title": a.title,
                    "description": a.description,
                    "activity_type": a.activity_type,
                    "engine": a.engine,
                    "h5p_package_path": a.h5p_package_path,
                    "payload": _loads(a.payload_json, {}),
                    "max_score": a.max_score,
                    "sequence": a.sequence,
                    "standalone_available": a.standalone_available,
                    "depends_on_lesson": a.depends_on_lesson,
                    "lesson_version": a.lesson_version,
                }
                for a in acts
            ],
        }

    @router.get("/school/curricula")
    async def list_curricula(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await require_school_study_access(db=db, user=user, organisation_id=organisation_id, allow_export=True)
        rows = (
            await db.execute(
                select(StudySchoolCurriculum)
                .where(StudySchoolCurriculum.organisation_id == org.id)
                .order_by(StudySchoolCurriculum.id.desc())
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "name": r.name,
                "academic_year": r.academic_year,
                "age_band": r.age_band,
                "class_group_id": r.class_group_id,
                "items": _loads(r.lesson_ids_json, []),
                "weeks": _loads(r.weeks_json, []),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    @router.post("/school/curricula/lesson")
    async def curriculum_set_lesson(
        body: CurriculumLessonIn,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Add a library lesson to the school's curriculum (or remove it again).

        Without curriculum_id the school's latest curriculum is used; one named
        «Curriculum <year>» is created on first add.
        """
        from app.modules.study.access import lesson_visible_to_schools

        org, _ = await require_school_study_access(db=db, user=user, organisation_id=organisation_id)
        if school_role_for(user, org.id) == MembershipRole.teacher:
            raise HTTPException(status_code=403, detail="اختيار دروس المنهج لمشرف المدرسة فقط")
        lesson = await db.get(StudyLesson, body.lesson_id)
        if not lesson or lesson.status != "published":
            raise HTTPException(status_code=404, detail="الدرس غير موجود أو غير منشور")
        if body.action == "add" and not lesson_visible_to_schools(lesson):
            raise HTTPException(status_code=400, detail="هذا الدرس غير موزّع على المدارس")

        def _lid(item: Any) -> int | None:
            if isinstance(item, dict) and item.get("lesson_id"):
                try:
                    return int(item["lesson_id"])
                except (TypeError, ValueError):
                    return None
            return item if isinstance(item, int) else None

        rows = (
            await db.execute(
                select(StudySchoolCurriculum)
                .where(StudySchoolCurriculum.organisation_id == org.id)
                .order_by(StudySchoolCurriculum.id.desc())
            )
        ).scalars().all()
        if body.curriculum_id:
            rows = [r for r in rows if r.id == body.curriculum_id]
            if not rows:
                raise HTTPException(status_code=404, detail="المنهج غير موجود")

        if body.action == "remove":
            for row in rows:
                items = _loads(row.lesson_ids_json, [])
                kept = [it for it in items if _lid(it) != lesson.id]
                if len(kept) != len(items):
                    row.lesson_ids_json = json.dumps(kept, ensure_ascii=False)
            await db.commit()
            return {"lesson_id": lesson.id, "in_curriculum": False}

        row = rows[0] if rows else None
        if row is None:
            row = StudySchoolCurriculum(
                organisation_id=org.id,
                name=f"Curriculum {date.today().year}",
                lesson_ids_json="[]",
                created_by_user_id=user.id,
            )
            db.add(row)
        items = _loads(row.lesson_ids_json, [])
        if not any(_lid(it) == lesson.id for it in items):
            items.append({"kind": "lesson", "lesson_id": lesson.id, "title": lesson.title})
            row.lesson_ids_json = json.dumps(items, ensure_ascii=False)
        await db.commit()
        await db.refresh(row)
        return {"lesson_id": lesson.id, "in_curriculum": True, "curriculum_id": row.id, "items": len(items)}

    @router.post("/school/curricula")
    async def create_curriculum(
        body: CurriculumIn,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _ = await require_school_study_access(db=db, user=user, organisation_id=organisation_id)
        row = StudySchoolCurriculum(
            organisation_id=org.id,
            name=body.name,
            academic_year=body.academic_year,
            age_band=body.age_band,
            class_group_id=body.class_group_id,
            lesson_ids_json=json.dumps(body.items, ensure_ascii=False),
            weeks_json=json.dumps(body.weeks or [], ensure_ascii=False),
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "name": row.name}

    async def _validate_items(db: AsyncSession, items: list[HomeworkItemIn]) -> list[dict]:
        if not items:
            raise HTTPException(status_code=400, detail="أضف عنصراً واحداً على الأقل للواجب")
        out: list[dict] = []
        for raw in items:
            key = raw.key or uuid.uuid4().hex[:12]
            item = {
                "key": key,
                "kind": raw.kind,
                "lesson_id": raw.lesson_id,
                "activity_id": raw.activity_id,
                "lesson_version": raw.lesson_version,
                "required": raw.required,
                "title": raw.title,
                "instructions": raw.instructions,
            }
            if raw.kind in ("lesson", "activity"):
                if not raw.lesson_id:
                    raise HTTPException(status_code=400, detail=f"العنصر «{raw.title}» يحتاج lesson_id")
                lesson = await db.get(StudyLesson, raw.lesson_id)
                if not lesson or lesson.status != "published":
                    raise HTTPException(status_code=400, detail=f"الدرس غير منشور: {raw.title}")
                item["lesson_version"] = raw.lesson_version or lesson.current_version
                if raw.kind == "activity":
                    if not raw.activity_id:
                        raise HTTPException(status_code=400, detail=f"النشاط «{raw.title}» يحتاج activity_id")
                    act = await db.get(StudyActivity, raw.activity_id)
                    if not act or act.lesson_id != lesson.id:
                        raise HTTPException(status_code=400, detail=f"نشاط غير صالح: {raw.title}")
                    if act.depends_on_lesson and not any(
                        i.kind == "lesson" and i.lesson_id == lesson.id for i in items
                    ):
                        # Dependency retained: activity may be assigned alone but marked depends_on_lesson
                        item["depends_on_lesson"] = True
                        item["dependency_warning"] = "هذا النشاط يعتمد على سياق القصة/الدرس"
                    if not act.standalone_available and raw.kind == "activity":
                        item["depends_on_lesson"] = True
            out.append(item)
        return out

    @router.post("/school/homework")
    async def create_interactive_homework(
        body: InteractiveHomeworkIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _ = await require_school_study_access(db=db, user=user, organisation_id=body.organisation_id)
        role = school_role_for(user, org.id)
        if role not in (MembershipRole.school_admin, MembershipRole.school_manager, MembershipRole.teacher):
            raise HTTPException(status_code=403, detail="غير مصرّح بإنشاء الواجبات")
        cg = await db.get(ClassGroup, body.class_group_id)
        if not cg or cg.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Class not found")
        items = await _validate_items(db, body.items)
        if role == MembershipRole.teacher:
            allowed = await _curriculum_ids(db, org.id)
            bad = [str(i.get("title")) for i in items if i.get("kind") == "lesson" and int(i.get("lesson_id") or 0) not in allowed]
            if bad:
                raise HTTPException(status_code=403, detail="هذه الدروس ليست ضمن منهج المدرسة: " + "، ".join(bad))
        primary_lesson = next((i["lesson_id"] for i in items if i.get("lesson_id")), None)
        audience = body.student_ids if body.student_ids else None
        hw = HomeworkAssignment(
            organisation_id=org.id,
            class_group_id=body.class_group_id,
            title=body.title,
            instructions=body.instructions or body.description,
            due_on=body.due_on,
            submission_type=body.submission_type,
            status=body.status,
            audience_json=json.dumps(audience, ensure_ascii=False) if audience is not None else None,
            attachments_json=json.dumps(body.attachments or [], ensure_ascii=False),
            study_lesson_id=primary_lesson,
            interactive_items_json=json.dumps(items, ensure_ascii=False),
            attempt_limit=body.attempt_limit,
            release_at=body.release_at,
            created_by_user_id=user.id,
        )
        db.add(hw)
        await db.flush()
        asg = StudyAssignment(
            organisation_id=org.id,
            lesson_id=primary_lesson,
            homework_assignment_id=hw.id,
            class_group_id=body.class_group_id,
            title=body.title,
            description=body.description,
            items_json=json.dumps(items, ensure_ascii=False),
            status="assigned" if body.status == "Published" else "draft",
            due_at=datetime.combine(body.due_on, datetime.min.time()).replace(tzinfo=timezone.utc)
            if body.due_on
            else None,
            release_at=body.release_at,
            attempt_limit=body.attempt_limit,
            audience_json=json.dumps(audience, ensure_ascii=False) if audience is not None else None,
            created_by_user_id=user.id,
        )
        db.add(asg)
        await db.flush()

        # Notify assigned students (and guardians) once when publishing
        notified = 0
        if body.status == "Published":
            student_ids = audience
            if not student_ids:
                student_ids = list(
                    (
                        await db.execute(
                            select(Enrollment.student_id).where(Enrollment.class_group_id == body.class_group_id)
                        )
                    ).scalars().all()
                )
            profiles = (
                await db.execute(select(StudentProfile).where(StudentProfile.id.in_(student_ids or [-1])))
            ).scalars().all()
            for sp in profiles:
                targets: list[int] = []
                if sp.user_id:
                    targets.append(sp.user_id)
                if sp.guardian_email:
                    gu = (
                        await db.execute(select(User).where(func.lower(User.email) == sp.guardian_email.lower()))
                    ).scalar_one_or_none()
                    if gu:
                        targets.append(gu.id)
                for uid in set(targets):
                    db.add(
                        AppNotification(
                            user_id=uid,
                            title="واجب تفاعلي جديد",
                            body=body.title,
                            kind="interactive_homework",
                        )
                    )
                    notified += 1
        await db.commit()
        return {
            "id": asg.id,
            "homework_assignment_id": hw.id,
            "organisation_id": org.id,
            "title": asg.title,
            "status": asg.status,
            "items": items,
            "notifications": notified,
        }

    @router.get("/school/homework")
    async def list_school_homework(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await require_school_study_access(
            db=db, user=user, organisation_id=organisation_id, allow_export=True
        )
        rows = (
            await db.execute(
                select(StudyAssignment)
                .where(StudyAssignment.organisation_id == org.id)
                .order_by(StudyAssignment.id.desc())
                .limit(200)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "homework_assignment_id": r.homework_assignment_id,
                "title": r.title,
                "status": r.status,
                "class_group_id": r.class_group_id,
                "items": _loads(r.items_json, []),
                "due_at": r.due_at.isoformat() if r.due_at else None,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    # Static path must be registered before /school/homework/{assignment_id}
    @router.get("/school/homework/mine")
    async def my_interactive_homework(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        """Student (or parent via linked student user) interactive homework list."""
        if not study_module_on() or not school_surfaces_on():
            raise HTTPException(status_code=403, detail="School Interactive Learning is disabled")
        profiles = (
            await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id))
        ).scalars().all()
        is_parent_view = False
        if not profiles:
            # Parent: view linked children homework via guardian email — progress POST still blocked
            profiles = (
                await db.execute(
                    select(StudentProfile).where(StudentProfile.guardian_email == (user.email or "").lower())
                )
            ).scalars().all()
            is_parent_view = bool(profiles)
        if not profiles:
            return []
        org_ids = list({p.organisation_id for p in profiles})
        class_ids = list(
            (
                await db.execute(
                    select(Enrollment.class_group_id).where(
                        Enrollment.student_id.in_([p.id for p in profiles])
                    )
                )
            ).scalars().all()
        )
        rows = (
            await db.execute(
                select(StudyAssignment)
                .where(
                    StudyAssignment.organisation_id.in_(org_ids),
                    StudyAssignment.status.in_(("assigned", "scheduled")),
                )
                .order_by(StudyAssignment.id.desc())
                .limit(100)
            )
        ).scalars().all()
        out = []
        for asg in rows:
            if asg.class_group_id and asg.class_group_id not in class_ids:
                continue
            from app.models import Organisation

            org = await db.get(Organisation, asg.organisation_id)
            if not org:
                continue
            st = await interactive_learning_status(db, org)
            # Locked orgs: hide for new access; export_only keeps historical homework visible
            if st["mode"] == "locked":
                continue
            items = _loads(asg.items_json, [])
            out.append(
                {
                    "id": asg.id,
                    "homework_assignment_id": asg.homework_assignment_id,
                    "organisation_id": asg.organisation_id,
                    "title": asg.title,
                    "description": asg.description,
                    "due_at": asg.due_at.isoformat() if asg.due_at else None,
                    "items": items,
                    "status": asg.status,
                    "mode": st["mode"],
                    "read_only": is_parent_view or st["mode"] == "export_only",
                }
            )
        return out

    @router.get("/school/homework/{assignment_id}")
    async def get_school_homework(
        assignment_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        asg = await db.get(StudyAssignment, assignment_id)
        if not asg:
            raise HTTPException(status_code=404, detail="الواجب غير موجود")
        # Staff path
        try:
            org, _ = await require_school_study_access(
                db=db, user=user, organisation_id=organisation_id or asg.organisation_id, allow_export=True
            )
            if asg.organisation_id != org.id:
                raise HTTPException(status_code=404, detail="الواجب غير موجود")
        except HTTPException:
            # Student path: must be enrolled in class / audience
            if not study_module_on() or not school_surfaces_on():
                raise
            sp = (
                await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id).limit(1))
            ).scalar_one_or_none()
            if not sp or sp.organisation_id != asg.organisation_id:
                raise HTTPException(status_code=403, detail="غير مصرّح")
            enrolled = (
                await db.execute(
                    select(Enrollment.id).where(
                        Enrollment.student_id == sp.id,
                        Enrollment.class_group_id == asg.class_group_id,
                    )
                )
            ).scalar_one_or_none()
            audience = _loads(asg.audience_json, None)
            if audience and sp.id not in audience:
                raise HTTPException(status_code=403, detail="الواجب غير معيّن لك")
            if not enrolled and not audience:
                raise HTTPException(status_code=403, detail="غير مسجّل في الفصل")
        return {
            "id": asg.id,
            "homework_assignment_id": asg.homework_assignment_id,
            "organisation_id": asg.organisation_id,
            "title": asg.title,
            "description": asg.description,
            "status": asg.status,
            "class_group_id": asg.class_group_id,
            "items": _loads(asg.items_json, []),
            "attempt_limit": asg.attempt_limit,
            "due_at": asg.due_at.isoformat() if asg.due_at else None,
            "release_at": asg.release_at.isoformat() if asg.release_at else None,
            "audience": _loads(asg.audience_json, None),
        }

    @router.get("/school/homework/{assignment_id}/monitor")
    async def monitor_homework(
        assignment_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _ = await require_school_study_access(
            db=db, user=user, organisation_id=organisation_id, allow_export=True
        )
        asg = await db.get(StudyAssignment, assignment_id)
        if not asg or asg.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="الواجب غير موجود")
        items = _loads(asg.items_json, [])
        audience = _loads(asg.audience_json, None)
        if audience:
            student_ids = list(audience)
        else:
            student_ids = list(
                (
                    await db.execute(
                        select(Enrollment.student_id).where(Enrollment.class_group_id == asg.class_group_id)
                    )
                ).scalars().all()
            )
        profiles = (
            await db.execute(select(StudentProfile).where(StudentProfile.id.in_(student_ids or [-1])))
        ).scalars().all()
        progress_rows = (
            await db.execute(select(StudyItemProgress).where(StudyItemProgress.assignment_id == asg.id))
        ).scalars().all()
        by_user: dict[int, list[StudyItemProgress]] = {}
        for p in progress_rows:
            by_user.setdefault(p.student_user_id, []).append(p)

        students_out = []
        not_started = in_progress = completed = 0
        for sp in profiles:
            uid = sp.user_id
            prow = by_user.get(uid or -1, [])
            required_keys = [i["key"] for i in items if i.get("required", True)]
            done_keys = {p.item_key for p in prow if p.status == "completed"}
            started = bool(prow)
            all_required_done = all(k in done_keys for k in required_keys) if required_keys else started
            if all_required_done and required_keys:
                completed += 1
                state = "completed"
            elif started:
                in_progress += 1
                state = "in_progress"
            else:
                not_started += 1
                state = "not_started"
            # classic homework submission if linked
            submission = None
            if asg.homework_assignment_id:
                submission = (
                    await db.execute(
                        select(HomeworkSubmission).where(
                            HomeworkSubmission.assignment_id == asg.homework_assignment_id,
                            HomeworkSubmission.student_id == sp.id,
                        )
                    )
                ).scalar_one_or_none()
            students_out.append(
                {
                    "student_id": sp.id,
                    "student_user_id": uid,
                    "name": sp.full_name,
                    "state": state,
                    "items": [
                        {
                            "item_key": p.item_key,
                            "status": p.status,
                            "score": p.score,
                            "max_score": p.max_score,
                            "attempts": p.attempts,
                            "completed_at": p.completed_at.isoformat() if p.completed_at else None,
                        }
                        for p in prow
                    ],
                    "submission": {
                        "id": submission.id,
                        "status": submission.status,
                        "grade": submission.grade,
                        "feedback": submission.feedback,
                        "file_url": submission.file_url,
                        "submitted_at": submission.submitted_at.isoformat() if submission.submitted_at else None,
                    }
                    if submission
                    else None,
                }
            )

        total = max(len(profiles), 1)
        return {
            "assignment_id": asg.id,
            "title": asg.title,
            "assigned_students": len(profiles),
            "not_started": not_started,
            "in_progress": in_progress,
            "completed": completed,
            "completion_percent": int(round((completed / total) * 100)),
            "items": items,
            "students": students_out,
        }

    @router.post("/school/homework/{assignment_id}/item-progress")
    async def save_item_progress(
        assignment_id: int,
        body: ItemProgressIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if not study_module_on() or not school_surfaces_on():
            raise HTTPException(status_code=403, detail="School Interactive Learning is disabled")
        asg = await db.get(StudyAssignment, assignment_id)
        if not asg:
            raise HTTPException(status_code=404, detail="الواجب غير موجود")
        from app.models import Organisation

        org = await db.get(Organisation, asg.organisation_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        st = await interactive_learning_status(db, org)
        if st["mode"] != "open":
            raise HTTPException(status_code=403, detail="الاشتراك غير نشط — لا يمكن إكمال عناصر جديدة")
        # Must be enrolled student user
        sp = (
            await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id).limit(1))
        ).scalar_one_or_none()
        if not sp or sp.organisation_id != asg.organisation_id:
            raise HTTPException(status_code=403, detail="طلاب المدرسة فقط يمكنهم تسجيل التقدّم")
        items = _loads(asg.items_json, [])
        if not any(i.get("key") == body.item_key for i in items):
            raise HTTPException(status_code=400, detail="عنصر غير موجود في الواجب")
        row = (
            await db.execute(
                select(StudyItemProgress).where(
                    StudyItemProgress.assignment_id == asg.id,
                    StudyItemProgress.student_user_id == user.id,
                    StudyItemProgress.item_key == body.item_key,
                )
            )
        ).scalar_one_or_none()
        if not row:
            row = StudyItemProgress(
                organisation_id=asg.organisation_id,
                assignment_id=asg.id,
                student_user_id=user.id,
                item_key=body.item_key,
            )
            db.add(row)
        row.status = body.status
        row.score = body.score
        row.max_score = body.max_score
        row.attempts = int(row.attempts or 0) + (1 if body.status == "completed" else 0)
        row.result_json = json.dumps(body.result or {}, ensure_ascii=False)
        if body.status == "completed":
            row.completed_at = _now()
        await db.commit()
        return {"ok": True, "item_key": body.item_key, "status": row.status}
