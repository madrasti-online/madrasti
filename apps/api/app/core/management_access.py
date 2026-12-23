"""Management and HR & Finance gates.

Free directory listing stays public. School tools and parent/student connection
open only for the demo school or an active paid subscription that has not expired.
HR & Finance can be subscribed independently via the hr_finance package option.
"""

from __future__ import annotations

import json
from datetime import date

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Membership,
    MembershipRole,
    Organisation,
    SchoolSubscription,
    StudentProfile,
    SubscriptionPackage,
    User,
)

DEMO_ADMIN_EMAIL = "school@madrasti.online"
# School 1 in the demo pack, plus the soft-launch school signed in as school@madrasti.online.
DEMO_SLUGS = {"test-noor"}
LOCKED_DETAIL = "Management subscription required. The public listing stays available."
HR_LOCKED_DETAIL = "HR & Finance subscription required."
HR_EXPORT_DETAIL = "HR & Finance subscription expired. Export-only access."
SUSPENDED_DETAIL = "This school is suspended by Madrasti. Please contact support@madrasti.online."


async def school_suspension(db: AsyncSession, org_id: int):
    from app.models import OrganisationSuspension

    return (
        await db.execute(select(OrganisationSuspension).where(OrganisationSuspension.organisation_id == org_id))
    ).scalar_one_or_none()


async def school_suspended(db: AsyncSession, org: Organisation) -> bool:
    return await school_suspension(db, org.id) is not None


def _package_options(pkg: SubscriptionPackage | None) -> list[str]:
    if pkg is None or not pkg.options_json:
        return []
    try:
        parsed = json.loads(pkg.options_json)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except json.JSONDecodeError:
        return []
    return []


def _is_management_package(pkg: SubscriptionPackage | None) -> bool:
    if pkg is None:
        return False
    if (pkg.code or "").strip().lower() == "free_listing":
        return False
    opts = _package_options(pkg)
    if "school_app" in opts or "parent_app" in opts:
        return True
    return float(pkg.price_gbp or 0) > 0


def _is_hr_finance_package(pkg: SubscriptionPackage | None) -> bool:
    if pkg is None:
        return False
    opts = _package_options(pkg)
    if "hr_finance" in opts:
        return True
    return (pkg.code or "").strip().lower() == "pro_unlimited"


def _subscription_current(sub: SchoolSubscription, today: date) -> bool:
    if sub.status not in ("Active", "Trial"):
        return False
    raw = (sub.renews_on or "").strip()
    if not raw:
        return False
    try:
        renews = date.fromisoformat(raw[:10])
    except ValueError:
        return False
    return renews >= today


def _days_until_renewal(sub: SchoolSubscription, today: date) -> int | None:
    raw = (sub.renews_on or "").strip()
    if not raw:
        return None
    try:
        renews = date.fromisoformat(raw[:10])
    except ValueError:
        return None
    return (renews - today).days


async def _demo_open(db: AsyncSession, org: Organisation) -> bool:
    if (org.slug or "") in DEMO_SLUGS or bool(getattr(org, "management_demo", False)):
        return True
    demo = (
        await db.execute(
            select(User.id)
            .join(Membership, Membership.user_id == User.id)
            .where(
                Membership.organisation_id == org.id,
                Membership.role == MembershipRole.school_admin,
                func.lower(User.email) == DEMO_ADMIN_EMAIL,
            )
            .limit(1)
        )
    ).first()
    return demo is not None


async def _latest_subscription(db: AsyncSession, org_id: int) -> SchoolSubscription | None:
    return (
        await db.execute(
            select(SchoolSubscription)
            .where(SchoolSubscription.organisation_id == org_id)
            .order_by(SchoolSubscription.updated_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def management_open(db: AsyncSession, org: Organisation) -> bool:
    if await school_suspended(db, org):
        return False
    if await _demo_open(db, org):
        return True
    sub = await _latest_subscription(db, org.id)
    if sub is None or not _subscription_current(sub, date.today()):
        return False
    if sub.package_id:
        pkg = await db.get(SubscriptionPackage, sub.package_id)
        if pkg is not None and (pkg.code or "").startswith("core_"):
            return True
        return _is_management_package(pkg)
    return float(sub.amount_gbp or 0) > 0


def school_approval_status(org: Organisation) -> str:
    return (getattr(org, "approval_status", None) or "approved").strip().lower() or "approved"


def school_in_setup(org: Organisation) -> bool:
    """Approved, never published: the school may add classes and lessons before going public."""
    return school_approval_status(org) == "approved" and not bool(org.is_listed) and getattr(org, "published_at", None) is None


async def require_management(db: AsyncSession, org: Organisation) -> None:
    if await school_suspended(db, org):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    if not await management_open(db, org):
        raise HTTPException(status_code=403, detail=LOCKED_DETAIL)


async def require_school_operations(db: AsyncSession, org: Organisation) -> None:
    """Classes and lessons wait for admin approval. Setup stays open until the school publishes."""
    if await school_suspended(db, org):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    if school_approval_status(org) != "approved":
        raise HTTPException(
            status_code=403,
            detail="Admin approval is required before adding classes and lessons",
        )
    # Each paid tool checks its own module after approval.


async def hr_finance_status(db: AsyncSession, org: Organisation) -> dict:
    """open | export_only | locked."""
    today = date.today()
    if await school_suspended(db, org):
        return {"mode": "locked", "open": False, "export_only": False, "days_left": None, "demo": False, "suspended": True}
    if await _demo_open(db, org):
        return {"mode": "open", "open": True, "export_only": False, "days_left": None, "demo": True}
    from app.services.school_modules import school_module_open

    if await school_module_open(db, org, "hr_finance"):
        return {"mode": "open", "open": True, "export_only": False, "days_left": None, "demo": False}
    sub = await _latest_subscription(db, org.id)
    if sub is None:
        return {"mode": "locked", "open": False, "export_only": False, "days_left": None, "demo": False}
    pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
    from app.services.school_packages import parse_grandfather

    grandfathered = "hr_finance" in parse_grandfather(getattr(sub, "grandfather_modules_json", None))
    from app.services.school_modules import school_module_open

    if await school_module_open(db, org, "hr_finance"):
        grandfathered = True
    if (
        not grandfathered
        and not _is_hr_finance_package(pkg)
        and not (sub.package_id is None and float(sub.amount_gbp or 0) > 0)
    ):
        return {"mode": "locked", "open": False, "export_only": False, "days_left": None, "demo": False}
    days = _days_until_renewal(sub, today)
    if _subscription_current(sub, today):
        return {
            "mode": "open",
            "open": True,
            "export_only": False,
            "days_left": days,
            "demo": False,
            "renews_on": sub.renews_on,
            "status": sub.status,
        }
    # Expired but previously had HR & Finance → export only
    return {
        "mode": "export_only",
        "open": False,
        "export_only": True,
        "days_left": days,
        "demo": False,
        "renews_on": sub.renews_on,
        "status": sub.status,
    }


async def hr_finance_open(db: AsyncSession, org: Organisation) -> bool:
    status = await hr_finance_status(db, org)
    return bool(status.get("open"))


async def require_hr_finance(db: AsyncSession, org: Organisation, *, allow_export: bool = False) -> dict:
    status = await hr_finance_status(db, org)
    if status.get("suspended"):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    if status["mode"] == "open":
        return status
    if allow_export and status["mode"] == "export_only":
        return status
    if status["mode"] == "export_only":
        raise HTTPException(status_code=403, detail=HR_EXPORT_DETAIL)
    raise HTTPException(status_code=403, detail=HR_LOCKED_DETAIL)


ONLINE_CLASSES_LOCKED = "Live Classroom subscription required for this school."
INTERACTIVE_LEARNING_LOCKED = "اشتراك التعلم التفاعلي مطلوب لهذه المدرسة."
INTERACTIVE_LEARNING_EXPIRED = "انتهى اشتراك التعلم التفاعلي. يمكن عرض التقارير التاريخية فقط."


async def online_classes_open(db: AsyncSession, org: Organisation) -> bool:
    """Schools need online_classes on an active paid/demo package. Tutors do not use this gate."""
    if await school_suspended(db, org):
        return False
    if await _demo_open(db, org):
        return True
    from app.services.school_modules import school_module_open

    from app.services.billing import live_agreement_active, overdue_live_invoice

    if await overdue_live_invoice(db, org.id):
        return False
    if await live_agreement_active(db, org.id):
        return True
    if await school_module_open(db, org, "live_classes"):
        return True
    if not await management_open(db, org):
        return False
    sub = await _latest_subscription(db, org.id)
    if sub is None or not _subscription_current(sub, date.today()):
        return False
    pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
    opts = _package_options(pkg)
    return "online_classes" in opts


async def require_online_classes(db: AsyncSession, org: Organisation) -> None:
    if await school_suspended(db, org):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    if not await online_classes_open(db, org):
        raise HTTPException(status_code=403, detail=ONLINE_CLASSES_LOCKED)


async def interactive_learning_status(db: AsyncSession, org: Organisation) -> dict:
    """Return entitlement mode for Interactive Learning package option.

    Modes: open | export_only | locked
    """
    today = date.today()
    demo = await _demo_open(db, org)
    sub = await _latest_subscription(db, org.id)
    pkg = await db.get(SubscriptionPackage, sub.package_id) if sub and sub.package_id else None
    opts = _package_options(pkg)
    from app.services.school_modules import school_module_open

    granted = await school_module_open(db, org, "interactive_learning")
    has_option = "interactive_learning" in opts or granted
    days = _days_until_renewal(sub, today) if sub else None
    current = _subscription_current(sub, today) if sub else False

    suspended = await school_suspended(db, org)
    if suspended:
        mode = "locked"
    elif granted or (has_option and current):
        mode = "open"
    elif has_option and sub and not current:
        mode = "export_only"
    elif demo and has_option:
        # Demo school still needs the package option attached; no invented entitlement.
        mode = "open"
    else:
        mode = "locked"

    return {
        "mode": mode,
        "has_option": has_option,
        "subscription_status": sub.status if sub else None,
        "renews_on": sub.renews_on if sub else None,
        "days_until_renewal": days,
        "package_code": pkg.code if pkg else None,
        "package_name": pkg.name if pkg else None,
        "demo_school": demo,
        "suspended": suspended,
    }


async def interactive_learning_open(db: AsyncSession, org: Organisation) -> bool:
    status = await interactive_learning_status(db, org)
    return status["mode"] == "open"


async def require_interactive_learning(db: AsyncSession, org: Organisation, *, allow_export: bool = False) -> dict:
    status = await interactive_learning_status(db, org)
    if status.get("suspended"):
        raise HTTPException(status_code=403, detail=SUSPENDED_DETAIL)
    if status["mode"] == "open":
        return status
    if allow_export and status["mode"] == "export_only":
        return status
    if status["mode"] == "export_only":
        raise HTTPException(status_code=403, detail=INTERACTIVE_LEARNING_EXPIRED)
    raise HTTPException(status_code=403, detail=INTERACTIVE_LEARNING_LOCKED)


STUDENT_LIMIT_DETAIL = (
    "Student limit reached for this school's plan ({used} of {limit} active students). "
    "Upgrade the plan or archive students to add more."
)


async def student_capacity(db: AsyncSession, org: Organisation) -> dict:
    """Seat limit from the current package (max_students). limit None = unlimited.

    Demo schools are unlimited. Only students with status Active use a seat; this
    one limit covers exercises, Quran and live classes because they all run on the roster.
    """
    limit: int | None = 0
    if await _demo_open(db, org):
        limit = None
    else:
        sub = await _latest_subscription(db, org.id)
        if sub is not None and sub.package_id and _subscription_current(sub, date.today()):
            pkg = await db.get(SubscriptionPackage, sub.package_id)
            if pkg is not None and (pkg.code or "") != "free_listing":
                if pkg.max_students is None:
                    limit = None
                else:
                    limit = int(pkg.max_students)
    used = (
        await db.execute(
            select(func.count())
            .select_from(StudentProfile)
            .where(StudentProfile.organisation_id == org.id, func.lower(StudentProfile.status) == "active")
        )
    ).scalar() or 0
    used = int(used)
    return {"limit": limit, "used": used, "remaining": None if limit is None else max(0, limit - used)}


async def require_student_capacity(db: AsyncSession, org: Organisation, adding: int = 1) -> None:
    cap = await student_capacity(db, org)
    if cap["limit"] is not None and cap["used"] + adding > cap["limit"]:
        raise HTTPException(
            status_code=403,
            detail={
                "code": "student_cap_reached",
                "used": cap["used"],
                "limit": cap["limit"],
                "message": STUDENT_LIMIT_DETAIL.format(used=cap["used"], limit=cap["limit"]),
            },
        )
