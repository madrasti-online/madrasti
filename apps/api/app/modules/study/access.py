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
    status = await require_interactive_learning(db, org, allow_export=allow_export)
    return org, status


def school_role_for(user: User, organisation_id: int) -> MembershipRole | None:
    for m in user.memberships or []:
        if m.organisation_id == organisation_id and m.role in SCHOOL_STAFF_ROLES:
            return m.role
    return None


def is_tech_demo_lesson(*, slug: str | None, title: str | None) -> bool:
    s = (slug or "").lower()
    t = title or ""
    return "h5p" in s or "demo" in s or "مختبر" in t


async def assert_can_play_lesson(db: AsyncSession, user: User, lesson_id: int) -> None:
    """Studio allowlist OR school staff with entitlement may open published lessons."""
    if not study_module_on():
        raise HTTPException(status_code=403, detail="Interactive Learning is disabled")
    if user_on_study_allowlist(user):
        return
    if not school_surfaces_on():
        raise HTTPException(status_code=403, detail="School Interactive Learning surfaces are disabled")
    from app.models.study import StudyLesson

    lesson = await db.get(StudyLesson, lesson_id)
    if not lesson or lesson.status != "published":
        raise HTTPException(status_code=404, detail="Published lesson not found")
    if is_tech_demo_lesson(slug=lesson.slug, title=lesson.title):
        raise HTTPException(status_code=404, detail="Published lesson not found")
    # School staff / entitled org
    await require_school_study_access(db=db, user=user, allow_export=True)
