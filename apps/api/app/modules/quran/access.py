"""Quran module access helpers — platform admin + school staff gates."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import GlobalRole, MembershipRole, Organisation, User
from app.models.academic import Enrollment, StudentProfile
from app.services.family import parent_owns_student_clause
from app.modules.quran import settings_service as qsettings

SCHOOL_STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
}


def require_platform_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _staff_org_ids(user: User) -> list[int]:
    return [m.organisation_id for m in (user.memberships or []) if m.role in SCHOOL_STAFF_ROLES]


def school_role_for(user: User, organisation_id: int) -> MembershipRole | None:
    for m in user.memberships or []:
        if m.organisation_id == organisation_id and m.role in SCHOOL_STAFF_ROLES:
            return m.role
    return None


async def resolve_school_org(
    db: AsyncSession,
    user: User,
    organisation_id: int | None,
) -> Organisation:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required for platform admin")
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
    from app.core.management_access import SUSPENDED_DETAIL, school_suspended

    if await school_suspended(db, org):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    return org


async def quran_school_status(db: AsyncSession) -> dict:
    """Soft status for Hub lock UI — does not raise."""
    cfg = await qsettings.public_admin_settings(db)
    enabled = bool(cfg.get("enabled"))
    schools = bool(cfg.get("schools_enabled"))
    healthy = cfg.get("integration_status") == "healthy"
    library_ready = bool(cfg.get("module_ready_for_schools")) or (enabled and healthy and schools)
    if not enabled or not healthy:
        mode = "locked"
        reason = "Quran integration is not healthy/enabled on the platform"
    elif not schools:
        mode = "locked"
        reason = "Quran is not enabled for schools yet (platform admin toggle)"
    else:
        mode = "open"
        reason = ""
    return {
        "mode": mode,
        "reason": reason,
        "enabled": enabled,
        "schools_enabled": schools,
        "integration_status": cfg.get("integration_status"),
        "library_hint": library_ready,
    }


async def require_school_quran_access(
    *,
    db: AsyncSession,
    user: User,
    organisation_id: int | None = None,
    allow_locked_status: bool = False,
) -> tuple[Organisation, dict]:
    status = await quran_school_status(db)
    org = await resolve_school_org(db, user, organisation_id)
    if status["mode"] != "open" and not allow_locked_status:
        raise HTTPException(status_code=403, detail=status["reason"] or "Quran school access locked")
    if user.global_role != GlobalRole.platform_admin:
        from app.core.management_access import require_school_operations

        await require_school_operations(db, org)
    from app.services.school_packages import require_school_module

    await require_school_module(db, org, "quran")
    return org, status


async def student_profile_for_user(db: AsyncSession, user: User) -> StudentProfile | None:
    return (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id).limit(1))
    ).scalar_one_or_none()


async def parent_student_ids(db: AsyncSession, user: User) -> list[int]:
    rows = (
        await db.execute(
            select(StudentProfile.id).where(parent_owns_student_clause(user))
        )
    ).scalars().all()
    return list(rows)


async def require_quran_open(db: AsyncSession) -> dict:
    status = await quran_school_status(db)
    if status["mode"] != "open":
        raise HTTPException(status_code=403, detail=status["reason"] or "Quran school access locked")
    return status


async def quran_personal_status(db: AsyncSession) -> dict:
    """Central module gate for personal programmes — does NOT require schools_enabled."""
    cfg = await qsettings.public_admin_settings(db)
    enabled = bool(cfg.get("enabled"))
    healthy = cfg.get("integration_status") == "healthy"
    if not enabled or not healthy:
        return {
            "mode": "locked",
            "reason": "Quran integration is not healthy/enabled on the platform",
            "enabled": enabled,
            "integration_status": cfg.get("integration_status"),
        }
    return {
        "mode": "open",
        "reason": "",
        "enabled": enabled,
        "integration_status": cfg.get("integration_status"),
    }


async def require_quran_personal_access(db: AsyncSession, *, raise_http: bool = True) -> dict:
    status = await quran_personal_status(db)
    if status["mode"] != "open" and raise_http:
        raise HTTPException(status_code=403, detail=status["reason"] or "Quran personal access locked")
    return status


async def assert_student_enrolled(
    db: AsyncSession,
    *,
    student_id: int,
    class_group_id: int,
) -> None:
    enr = (
        await db.execute(
            select(Enrollment).where(
                Enrollment.student_id == student_id,
                Enrollment.class_group_id == class_group_id,
                Enrollment.status == "Active",
            )
        )
    ).scalar_one_or_none()
    if not enr:
        raise HTTPException(status_code=403, detail="Student not enrolled in this class")
