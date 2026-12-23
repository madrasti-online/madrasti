"""Separate school modules: free website listing, paid tools, and admin prices."""

from __future__ import annotations

import json
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.management_access import _demo_open, _latest_subscription, _package_options, _subscription_current
from app.models import Organisation, SubscriptionPackage
from app.models.school_module import SchoolModuleGrant, SchoolModuleOffer

FREE_PAGES = {
    "dashboard",
    "settings",
    "registration",
    "account",
    "theme",
    "announcements",
    "enquiries",
    "modules",
    "reportSafety",
}

# Each paid module owns its own dashboard pages. Pages are not shared across modules.
MODULE_DEFAULTS: tuple[dict, ...] = (
    {
        "code": "mobile_app",
        "name": "Mobile app",
        "description": "Show this school listing and its announcements in the Madrasti mobile app. The website listing stays free without this module.",
        "price_gbp": Decimal("15.00"),
        "sort_order": 10,
        "pages": (),
        "legacy": (),
    },
    {
        "code": "classes",
        "name": "Classes",
        "description": "Create classes, set the timetable, take attendance, record grades, and run school activities.",
        "price_gbp": Decimal("25.00"),
        "sort_order": 20,
        "pages": ("classes", "timetable", "attendance", "grades", "activities", "progressNotes"),
        "legacy": ("academic", "learning"),
    },
    {
        "code": "students",
        "name": "Students and families",
        "description": "Keep student profiles, link parents, and share the school join QR.",
        "price_gbp": Decimal("19.00"),
        "sort_order": 30,
        "pages": ("linking", "students", "parents", "qr"),
        "legacy": ("school_tools", "family_tools"),
    },
    {
        "code": "staff",
        "name": "Staff",
        "description": "Invite teachers and assistants, and set staff roles.",
        "price_gbp": Decimal("12.00"),
        "sort_order": 40,
        "pages": ("staff", "roles"),
        "legacy": (),
    },
    {
        "code": "messages",
        "name": "Messages",
        "description": "Message parents and staff from the school inbox.",
        "price_gbp": Decimal("9.00"),
        "sort_order": 50,
        "pages": ("messages",),
        "legacy": (),
    },
    {
        "code": "quran",
        "name": "Quran",
        "description": "Assign Quran homework, review recitation, and follow memorisation.",
        "price_gbp": Decimal("19.00"),
        "sort_order": 60,
        "pages": ("quranSchool", "quranAssign", "quranHomework", "quranReview"),
        "legacy": ("quran",),
    },
    {
        "code": "interactive_learning",
        "name": "Interactive Learning",
        "description": "Use the school learning library, homework builder, curriculum, and student reports.",
        "price_gbp": Decimal("29.00"),
        "sort_order": 70,
        "pages": (
            "ilOverview",
            "ilLibrary",
            "ilBuilder",
            "ilHomework",
            "ilCurriculum",
            "ilMonitor",
            "ilReports",
            "ilSubscription",
        ),
        "legacy": ("study",),
    },
    {
        "code": "fees",
        "name": "Fees and invoices",
        "description": "Create fee invoices and record parent payments.",
        "price_gbp": Decimal("19.00"),
        "sort_order": 80,
        "pages": ("finance",),
        "legacy": ("fees",),
    },
    {
        "code": "live_classes",
        "name": "Live classes",
        "description": "Run online live classes for this school.",
        "price_gbp": Decimal("19.00"),
        "sort_order": 90,
        "pages": ("live",),
        "legacy": ("classroom",),
    },
    {
        "code": "marketing",
        "name": "Marketing",
        "description": "Publish a paid school banner on the Madrasti front page and run school marketing campaigns.",
        "price_gbp": Decimal("29.00"),
        "sort_order": 100,
        "pages": ("campaigns",),
        "legacy": (),
    },
    {
        "code": "safeguarding",
        "name": "Safeguarding",
        "description": "Appoint safeguarding officers and manage school safeguarding cases. Anyone can still send a safeguarding report.",
        "price_gbp": Decimal("9.00"),
        "sort_order": 110,
        "pages": ("safeguarding",),
        "legacy": (),
    },
    {
        "code": "hr_finance",
        "name": "HR and finance",
        "description": "Manage staff HR, leave, expenses, teacher pay, accounting, and school reports.",
        "price_gbp": Decimal("29.00"),
        "sort_order": 120,
        "pages": ("hr", "expenses", "teacherPay", "leave", "accounting", "reports", "hrSettings"),
        "legacy": ("hr_finance",),
    },
)

PAGE_MODULE = {page: row["code"] for row in MODULE_DEFAULTS for page in row["pages"]}
LEGACY_TO_MODULE = {legacy: row["code"] for row in MODULE_DEFAULTS for legacy in row["legacy"]}
WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def defaults_by_code() -> dict[str, dict]:
    return {row["code"]: row for row in MODULE_DEFAULTS}


async def ensure_school_module_offers(db: AsyncSession) -> None:
    for row in MODULE_DEFAULTS:
        existing = (
            await db.execute(select(SchoolModuleOffer).where(SchoolModuleOffer.code == row["code"]))
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                SchoolModuleOffer(
                    code=row["code"],
                    name=row["name"],
                    description=row["description"],
                    price_gbp=row["price_gbp"],
                    is_active=True,
                    sort_order=row["sort_order"],
                )
            )
    await db.commit()


def offer_out(row: SchoolModuleOffer) -> dict:
    pages = list(defaults_by_code().get(row.code, {}).get("pages") or ())
    return {
        "code": row.code,
        "name": row.name,
        "description": row.description,
        "price_gbp": float(row.price_gbp or 0),
        "is_active": bool(row.is_active),
        "sort_order": row.sort_order,
        "pages": pages,
    }


async def list_offers(db: AsyncSession, *, active_only: bool = True) -> list[SchoolModuleOffer]:
    await ensure_school_module_offers(db)
    stmt = select(SchoolModuleOffer).order_by(SchoolModuleOffer.sort_order, SchoolModuleOffer.name)
    if active_only:
        stmt = stmt.where(SchoolModuleOffer.is_active.is_(True))
    return list((await db.execute(stmt)).scalars().all())


def _grant_current(grant: SchoolModuleGrant, today: date) -> bool:
    if (grant.status or "") not in ("Active", "Trial"):
        return False
    raw = (grant.renews_on or "").strip()
    if not raw:
        return False
    try:
        return date.fromisoformat(raw[:10]) >= today
    except ValueError:
        return False


async def granted_module_codes(db: AsyncSession, org_id: int) -> set[str]:
    rows = (
        await db.execute(select(SchoolModuleGrant).where(SchoolModuleGrant.organisation_id == org_id))
    ).scalars().all()
    today = date.today()
    return {row.module_code for row in rows if _grant_current(row, today)}


async def package_module_codes(db: AsyncSession, org: Organisation) -> set[str]:
    """Keep modules already included in a current paid package."""
    from app.services.school_packages import modules_for_package, parse_grandfather

    sub = await _latest_subscription(db, org.id)
    if sub is None or not _subscription_current(sub, date.today()):
        return set()
    pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
    legacy = modules_for_package(pkg) | parse_grandfather(getattr(sub, "grandfather_modules_json", None))
    codes = {LEGACY_TO_MODULE[item] for item in legacy if item in LEGACY_TO_MODULE}
    opts = set(_package_options(pkg))
    if "marketing" in opts:
        codes.add("marketing")
    if "safeguarding" in opts or (pkg is not None and float(pkg.price_gbp or 0) > 0):
        codes.add("safeguarding")
    if "school_app" in opts or "parent_app" in opts or (pkg is not None and (pkg.code or "") != "free_listing"):
        codes.update({"mobile_app", "staff", "messages", "students", "classes"})
    if "fees" in opts:
        codes.add("fees")
    return codes


async def open_module_codes(db: AsyncSession, org: Organisation) -> set[str]:
    if await _demo_open(db, org):
        return {row["code"] for row in MODULE_DEFAULTS}
    status = (getattr(org, "approval_status", None) or "approved").strip().lower()
    if status != "approved":
        return set()
    opened = await granted_module_codes(db, org.id) | await package_module_codes(db, org)
    from app.core.management_access import _demo_open, management_open
    from app.services.billing import live_agreement_active, overdue_live_invoice

    if await management_open(db, org):
        opened.update(
            {
                "mobile_app",
                "classes",
                "students",
                "staff",
                "messages",
                "quran",
                "fees",
                "safeguarding",
                "hr_finance",
            }
        )
    if await _demo_open(db, org):
        opened.add("live_classes")
    elif await live_agreement_active(db, org.id) and not await overdue_live_invoice(db, org.id):
        opened.add("live_classes")
    return opened


async def school_module_open(db: AsyncSession, org: Organisation, code: str) -> bool:
    return code in await open_module_codes(db, org)


async def require_school_feature(db: AsyncSession, org: Organisation, code: str) -> None:
    if await school_module_open(db, org, code):
        return
    raise HTTPException(status_code=403, detail={"code": "module_subscription_required", "module": code})


async def legacy_codes_for_school(db: AsyncSession, org: Organisation) -> set[str]:
    """Map open school modules onto the older module codes used by existing APIs."""
    status = (getattr(org, "approval_status", None) or "approved").strip().lower()
    if status != "approved" and not await _demo_open(db, org):
        return set()
    opened = await open_module_codes(db, org)
    codes = {"announcements"}
    for row in MODULE_DEFAULTS:
        if row["code"] in opened:
            codes.update(row["legacy"])
    return codes


async def activate_modules(
    db: AsyncSession,
    org: Organisation,
    codes: list[str],
    *,
    amount_by_code: dict[str, Decimal] | None = None,
) -> None:
    renews = (date.today() + timedelta(days=32)).isoformat()
    for code in codes:
        row = (
            await db.execute(
                select(SchoolModuleGrant).where(
                    SchoolModuleGrant.organisation_id == org.id,
                    SchoolModuleGrant.module_code == code,
                )
            )
        ).scalar_one_or_none()
        amount = (amount_by_code or {}).get(code, Decimal("0"))
        if row is None:
            db.add(
                SchoolModuleGrant(
                    organisation_id=org.id,
                    module_code=code,
                    status="Active",
                    renews_on=renews,
                    amount_gbp=amount,
                )
            )
        else:
            row.status = "Active"
            row.renews_on = renews
            row.amount_gbp = amount


def clean_teaching(raw: object, allowed_codes: set[str]) -> list[dict]:
    if not isinstance(raw, list):
        return []
    cleaned: list[dict] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        code = str(item.get("subject_code") or "").strip().lower()
        if code not in allowed_codes or code in seen:
            continue
        days = []
        for day in item.get("days") or []:
            key = str(day).strip().lower()[:3]
            if key in WEEKDAYS and key not in days:
                days.append(key)
        seen.add(code)
        cleaned.append({"subject_code": code, "days": days})
    return cleaned


def teaching_from_details(details_json: str | None) -> list[dict]:
    if not details_json:
        return []
    try:
        data = json.loads(details_json)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, dict):
        return []
    raw = data.get("teaching")
    return raw if isinstance(raw, list) else []


async def public_teaching(db: AsyncSession, details_json: str | None) -> list[dict]:
    from app.models.ops import TeachingCatalogOption

    rows = teaching_from_details(details_json)
    if not rows:
        return []
    codes = [str(item.get("subject_code") or "") for item in rows if isinstance(item, dict)]
    catalog = (
        await db.execute(select(TeachingCatalogOption).where(TeachingCatalogOption.code.in_(codes)))
    ).scalars().all()
    labels = {row.code: row for row in catalog}
    out = []
    for item in rows:
        if not isinstance(item, dict):
            continue
        code = str(item.get("subject_code") or "")
        opt = labels.get(code)
        out.append(
            {
                "subject_code": code,
                "label": opt.label if opt else code,
                "label_ar": (opt.label_ar if opt else None),
                "days": [str(day) for day in (item.get("days") or [])],
            }
        )
    return out
