"""Feature-flag and allowlist guards for the Interactive Learning module."""

from __future__ import annotations

from fastapi import Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.management_access import require_interactive_learning
from app.models import GlobalRole, MembershipRole, Organisation, User


def study_allowlist() -> set[str]:
    raw = (settings.study_test_account_emails or "").strip()
    if not raw:
        return set()
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def study_module_on() -> bool:
    return bool(settings.study_module_enabled)


def paid_generation_on() -> bool:
    return bool(settings.study_paid_generation_enabled)


def school_surfaces_on() -> bool:
    return bool(settings.study_school_surfaces_enabled)


def user_on_study_allowlist(user: User) -> bool:
    email = (user.email or "").strip().lower()
    if not email:
        return False
    return email in study_allowlist()


def require_study_access(user: User = Depends(get_current_user)) -> User:
    """Studio / AI creation: module on + explicit allowlist only.

    Platform admin role alone is NOT enough.
    """
    if not study_module_on():
        raise HTTPException(status_code=403, detail="Interactive Learning is disabled")
    allow = study_allowlist()
    if not allow:
        raise HTTPException(
            status_code=403,
            detail="Interactive Learning allowlist is empty — set STUDY_TEST_ACCOUNT_EMAILS",
        )
    if user_on_study_allowlist(user):
        return user
    raise HTTPException(
        status_code=403,
        detail="Interactive Learning access is restricted to explicitly allowlisted test administrators",
    )


def require_study_admin(user: User = Depends(require_study_access)) -> User:
    """Studio / creation surfaces: allowlisted test administrators only."""
    return user


def require_paid_generation(user: User = Depends(require_study_admin)) -> User:
    if not paid_generation_on():
        raise HTTPException(
            status_code=403,
            detail="Paid AI generation is disabled until a test budget is approved",
        )
    return user


SCHOOL_STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
}


def _staff_org_ids(user: User) -> list[int]:
    return [m.organisation_id for m in (user.memberships or []) if m.role in SCHOOL_STAFF_ROLES]


async def resolve_school_org(
    db: AsyncSession,
    user: User,
    organisation_id: int | None,
) -> Organisation:
    if user.global_role == GlobalRole.platform_admin and user_on_study_allowlist(user):
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = await db.get(Organisation, organisation_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org
    staff_ids = _staff_org_ids(user)
    if not staff_ids:
        raise HTTPException(status_code=403, detail="School staff only")
    oid = organisation_id or staff_ids[0]
    if oid not in staff_ids:
        raise HTTPException(status_code=403, detail="Not a member of this organisation")
    org = await db.get(Organisation, oid)
    if not org:
        raise HTTPException(status_code=404, detail="Organisation not found")
    return org


async def require_school_study_access(
    *,
    db: AsyncSession,
    user: User,
    organisation_id: int | None = None,
    allow_export: bool = False,
) -> tuple[Organisation, dict]:
    """School Interactive Learning surfaces: global school flag + package entitlement."""
    if not study_module_on():
        raise HTTPException(status_code=403, detail="Interactive Learning is disabled")
    if not school_surfaces_on():
        raise HTTPException(
            status_code=403,
            detail="School Interactive Learning surfaces are disabled (STUDY_SCHOOL_SURFACES_ENABLED)",
        )
    org = await resolve_school_org(db, user, organisation_id)
    from app.services.school_packages import school_has_module

    status = await require_interactive_learning(db, org, allow_export=allow_export)
    if not allow_export and not await school_has_module(db, org, "study"):
        raise HTTPException(status_code=403, detail={"code": "module_not_in_package", "module": "study"})
    return org, status


def school_role_for(user: User, organisation_id: int) -> MembershipRole | None:
    for m in user.memberships or []:
        if m.organisation_id == organisation_id and m.role in SCHOOL_STAFF_ROLES:
            return m.role
    return None


def is_tech_demo_lesson(*, slug: str | None, title: str | None) -> bool:
    """True only for technical/QA sandbox lessons — not educational seed content."""
    s = (slug or "").lower()
    t = title or ""
    return (
        "h5p" in s
        or s.endswith("-demo")
        or s.endswith("_demo")
        or "-demo-" in s
        or s == "demo"
        or "visual-teaching-demo" in s
        or "مختبر" in t
    )


def lesson_visible_to_schools(lesson) -> bool:
    """Published + explicitly distributed + not a technical sandbox lesson."""
    if not lesson or getattr(lesson, "status", None) != "published":
        return False
    if is_tech_demo_lesson(slug=getattr(lesson, "slug", None), title=getattr(lesson, "title", None)):
        return False
    return bool(getattr(lesson, "school_distributed", False))


async def _user_assigned_lesson(db: AsyncSession, user: User, lesson_id: int) -> bool:
    """True if this user is a student (or linked guardian) with homework containing the lesson."""
    import json

    from sqlalchemy import select

    from app.models.academic import Enrollment, StudentProfile
    from app.models.study import StudyAssignment

    profiles = (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id))
    ).scalars().all()
    if not profiles:
        # Parent may open assigned lessons read-only for linked children
        from app.services.family import parent_owns_student_clause

        profiles = (
            await db.execute(select(StudentProfile).where(parent_owns_student_clause(user)))
        ).scalars().all()
    if not profiles:
        return False

    org_ids = list({p.organisation_id for p in profiles})
    student_ids = [p.id for p in profiles]
    class_ids = list(
        (
            await db.execute(
                select(Enrollment.class_group_id).where(Enrollment.student_id.in_(student_ids))
            )
        ).scalars().all()
    )
    if not class_ids and not student_ids:
        return False

    rows = (
        await db.execute(
            select(StudyAssignment).where(
                StudyAssignment.organisation_id.in_(org_ids),
                StudyAssignment.status.in_(("assigned", "scheduled")),
            )
        )
    ).scalars().all()

    for asg in rows:
        if asg.class_group_id and asg.class_group_id not in class_ids:
            # Still allow if student is in explicit audience
            try:
                audience = json.loads(asg.audience_json or "null")
            except json.JSONDecodeError:
                audience = None
            if not (isinstance(audience, list) and any(sid in audience for sid in student_ids)):
                continue
        else:
            try:
                audience = json.loads(asg.audience_json or "null")
            except json.JSONDecodeError:
                audience = None
            if isinstance(audience, list) and audience and not any(sid in audience for sid in student_ids):
                continue

        if asg.lesson_id and int(asg.lesson_id) == int(lesson_id):
            return True
        try:
            items = json.loads(asg.items_json or "[]")
        except json.JSONDecodeError:
            items = []
        for it in items:
            if not isinstance(it, dict):
                continue
            try:
                lid = int(it.get("lesson_id") or 0)
            except (TypeError, ValueError):
                lid = 0
            if lid == int(lesson_id):
                return True
    return False


async def _self_study_planned_lesson(db: AsyncSession, user: User, lesson_id: int) -> bool:
    """Self Study learner (or linked parent) may play a lesson the planner scheduled for that learner."""
    import json

    from sqlalchemy import or_, select

    from app.models.self_study import SelfStudyLearner, SelfStudyParentLink
    from app.models.self_study_curriculum import SelfStudySession
    from app.models.study import StudyLesson
    from app.modules.self_study import content_inventory as inv

    lesson = await db.get(StudyLesson, lesson_id)
    if lesson is None or not inv.lesson_catalog_eligible(lesson):
        return False
    learner_ids = (
        await db.execute(
            select(SelfStudyLearner.id).where(
                or_(
                    SelfStudyLearner.user_id == user.id,
                    SelfStudyLearner.id.in_(
                        select(SelfStudyParentLink.learner_id).where(
                            SelfStudyParentLink.parent_user_id == user.id,
                            SelfStudyParentLink.status == "active",
                        )
                    ),
                )
            )
        )
    ).scalars().all()
    if not learner_ids:
        return False
    sessions = (
        await db.execute(select(SelfStudySession).where(SelfStudySession.learner_id.in_(learner_ids)))
    ).scalars().all()
    for s in sessions:
        if s.lesson_id == lesson_id:
            return True
        obj = json.loads(s.objectives_json or "{}")
        ids = obj.get("lesson_ids") or [a.get("lesson_id") for a in (obj.get("activities") or [])]
        if lesson_id in {int(i) for i in ids if i}:
            return True
    return False


async def _user_self_study_lesson(db: AsyncSession, user: User, lesson_id: int) -> bool:
    """True if this user has an active Self Study session / curriculum item for the lesson."""
    import json

    from sqlalchemy import select

    from app.models.self_study import SelfStudyLearner
    from app.models.self_study_curriculum import SelfStudySession
    from app.modules.self_study import entitlements as ss_ent

    learners = (
        await db.execute(select(SelfStudyLearner).where(SelfStudyLearner.user_id == user.id))
    ).scalars().all()
    if not learners:
        return False
    from app.core.config import settings as _settings

    qa_account = (user.email or "").strip().lower() in {
        e.strip().lower() for e in (_settings.self_study_menu_both_emails or "").split(",") if e.strip()
    }
    for learner in learners:
        ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
        if not qa_account and (not ent.get("has_active_subscription") or not ent.get("arabic_access")):
            continue
        # Direct session pointer
        hit = (
            await db.execute(
                select(SelfStudySession.id)
                .where(
                    SelfStudySession.learner_id == learner.id,
                    SelfStudySession.lesson_id == int(lesson_id),
                )
                .limit(1)
            )
        ).scalar_one_or_none()
        if hit:
            return True
        # objectives_json may list activities / lesson_ids for the session
        rows = (
            await db.execute(
                select(SelfStudySession).where(SelfStudySession.learner_id == learner.id).limit(40)
            )
        ).scalars().all()
        for s in rows:
            try:
                obj = json.loads(s.objectives_json or "{}")
            except json.JSONDecodeError:
                obj = {}
            if not isinstance(obj, dict):
                continue
            lids: list[int] = []
            if obj.get("lesson_id"):
                try:
                    lids.append(int(obj["lesson_id"]))
                except (TypeError, ValueError):
                    pass
            for x in obj.get("lesson_ids") or []:
                try:
                    lids.append(int(x))
                except (TypeError, ValueError):
                    pass
            for a in obj.get("activities") or []:
                if isinstance(a, dict) and a.get("lesson_id"):
                    try:
                        lids.append(int(a["lesson_id"]))
                    except (TypeError, ValueError):
                        pass
            if int(lesson_id) in lids:
                return True
    return False


async def _user_classic_homework_lesson(db: AsyncSession, user: User, lesson_id: int) -> bool:
    """True if learning homework (study_lesson_id / interactive_items) assigns this lesson."""
    import json

    from sqlalchemy import select

    from app.models.academic import Enrollment, StudentProfile
    from app.models.learning import HomeworkAssignment

    profiles = (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id))
    ).scalars().all()
    if not profiles:
        return False
    student_ids = [p.id for p in profiles]
    class_ids = list(
        (
            await db.execute(
                select(Enrollment.class_group_id).where(Enrollment.student_id.in_(student_ids))
            )
        ).scalars().all()
    )
    if not class_ids:
        return False
    rows = (
        await db.execute(
            select(HomeworkAssignment).where(
                HomeworkAssignment.class_group_id.in_(class_ids),
            )
        )
    ).scalars().all()
    for a in rows:
        st = str(getattr(a, "status", "") or "").strip().lower()
        if st and st not in ("published", "assigned", "active", "open"):
            continue
        if getattr(a, "study_lesson_id", None) and int(a.study_lesson_id) == int(lesson_id):
            return True
        try:
            items = json.loads(getattr(a, "interactive_items_json", None) or "[]")
        except json.JSONDecodeError:
            items = []
        if not isinstance(items, list):
            items = []
        for it in items:
            if not isinstance(it, dict):
                continue
            try:
                lid = int(it.get("lesson_id") or it.get("study_lesson_id") or 0)
            except (TypeError, ValueError):
                lid = 0
            if lid == int(lesson_id):
                return True
    return False


async def assert_can_play_lesson(db: AsyncSession, user: User, lesson_id: int) -> None:
    """Allow: studio allowlist, assigned homework, Self Study Arabic, or school staff + distributed."""
    if not study_module_on():
        raise HTTPException(status_code=403, detail="Interactive Learning is disabled")
    if user_on_study_allowlist(user):
        return
    if await _self_study_planned_lesson(db, user, lesson_id):
        from app.models.self_study import SelfStudyLearner
        from app.modules.self_study import entitlements as ss_ent
        from sqlalchemy import or_, select

        learners = (
            await db.execute(
                select(SelfStudyLearner).where(
                    or_(
                        SelfStudyLearner.user_id == user.id,
                    )
                )
            )
        ).scalars().all()
        allowed = False
        for learner in learners:
            ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
            if ent.get("arabic_access"):
                allowed = True
                break
        if not allowed:
            from app.models.self_study import SelfStudyParentLink

            child_ids = (
                await db.execute(
                    select(SelfStudyParentLink.learner_id).where(
                        SelfStudyParentLink.parent_user_id == user.id,
                        SelfStudyParentLink.status == "active",
                    )
                )
            ).scalars().all()
            for learner_id in child_ids:
                ent = await ss_ent.entitlement_summary_for_learner(db, int(learner_id))
                if ent.get("arabic_access"):
                    allowed = True
                    break
        if not allowed and not user_on_study_allowlist(user):
            raise HTTPException(status_code=403, detail="Arabic self-study hours are required")
        return

    from app.models.study import StudyLesson

    lesson = await db.get(StudyLesson, lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Published lesson not found")
    if is_tech_demo_lesson(slug=lesson.slug, title=lesson.title):
        raise HTTPException(status_code=404, detail="Published lesson not found")
    if lesson.status == "published" and bool(getattr(lesson, "is_free_sample", False)):
        return

    # Assigned Self Study / homework must work for curriculum drafts still in
    # review/approved — do NOT require catalog "published" for those paths.
    if await _user_self_study_lesson(db, user, lesson_id):
        return
    if await _user_assigned_lesson(db, user, lesson_id):
        return
    if await _user_classic_homework_lesson(db, user, lesson_id):
        return

    # School catalog / staff preview: published + distributed only
    if lesson.status != "published":
        raise HTTPException(status_code=404, detail="Published lesson not found")

    if not school_surfaces_on():
        raise HTTPException(status_code=403, detail="School Interactive Learning surfaces are disabled")

    # School staff: only distributed catalog lessons
    try:
        await require_school_study_access(db=db, user=user, allow_export=True)
    except HTTPException as e:
        raise HTTPException(
            status_code=403,
            detail="هذا الدرس غير متاح — افتحه من واجبك المدرسي أو بعد توزيعه للمدرسة",
        ) from e
    if bool(getattr(lesson, "school_distributed", False)):
        return
    raise HTTPException(status_code=404, detail="Published lesson not found")
