"""Canonical school packages, grandfathered modules, and staff module gates."""

from __future__ import annotations

import json
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.management_access import _demo_open, _latest_subscription, _package_options, _subscription_current
from app.models import Organisation, SchoolSubscription, SubscriptionPackage

STARTER_MODULES = ("academic", "learning", "announcements", "school_tools", "family_tools")
GROWTH_MODULES = STARTER_MODULES + ("fees", "quran")
PRO_MODULES = GROWTH_MODULES + ("study", "classroom", "hr_finance")

CORE_OPTIONS = [
    "public_listing",
    "school_app",
    "parent_app",
    "messaging",
    "fees",
    "attendance",
    "announcements",
    "join_qr",
    "safeguarding",
    "quran",
    "hr_finance",
]

PACKAGE_CATALOG = (
    {
        "code": "free_listing",
        "name": "Free listing",
        "description": "Public directory listing and website announcements.",
        "price_gbp": Decimal("0"),
        "max_students": 0,
        "sort_order": 10,
        "modules": (),
        "options": ["public_listing"],
        "billing_period": "year",
    },
    {
        "code": "core_100",
        "name": "Core — up to 100 students",
        "description": "Yearly core: mobile app, family management, push, and school tools.",
        "price_gbp": Decimal("99"),
        "max_students": 100,
        "sort_order": 20,
        "modules": PRO_MODULES,
        "options": CORE_OPTIONS,
        "billing_period": "year",
    },
    {
        "code": "core_200",
        "name": "Core — 101 to 200 students",
        "description": "Yearly core for 101 to 200 active students.",
        "price_gbp": Decimal("170"),
        "max_students": 200,
        "sort_order": 30,
        "modules": PRO_MODULES,
        "options": CORE_OPTIONS,
        "billing_period": "year",
    },
    {
        "code": "core_300",
        "name": "Core — 201 to 300 students",
        "description": "Yearly core for 201 to 300 active students.",
        "price_gbp": Decimal("250"),
        "max_students": 300,
        "sort_order": 40,
        "modules": PRO_MODULES,
        "options": CORE_OPTIONS,
        "billing_period": "year",
    },
    {
        "code": "core_500",
        "name": "Core — 301 to 500 students",
        "description": "Yearly core for 301 to 500 active students.",
        "price_gbp": Decimal("350"),
        "max_students": 500,
        "sort_order": 50,
        "modules": PRO_MODULES,
        "options": CORE_OPTIONS,
        "billing_period": "year",
    },
    {
        "code": "core_501",
        "name": "Core — 501+ students",
        "description": "Yearly core for 501 or more active students.",
        "price_gbp": Decimal("450"),
        "max_students": None,
        "sort_order": 60,
        "modules": PRO_MODULES,
        "options": CORE_OPTIONS,
        "billing_period": "year",
    },
)

ALL_SCHOOL_MODULES = set(PRO_MODULES)


def catalog_by_code() -> dict[str, dict]:
    return {row["code"]: row for row in PACKAGE_CATALOG}


def modules_for_package(pkg: SubscriptionPackage | None) -> set[str]:
    if pkg is None:
        return set()
    catalog = catalog_by_code().get((pkg.code or "").strip().lower())
    if catalog is not None:
        return set(catalog["modules"])
    opts = set(_package_options(pkg))
    modules: set[str] = set()
    if "school_app" in opts or "parent_app" in opts:
        modules.update(STARTER_MODULES)
    if "fees" in opts:
        modules.add("fees")
    if "quran" in opts:
        modules.add("quran")
    if "interactive_learning" in opts:
        modules.add("study")
    if "online_classes" in opts:
        modules.add("classroom")
    if "hr_finance" in opts:
        modules.add("hr_finance")
    return modules


def parse_grandfather(raw: str | None) -> set[str]:
    if not raw:
        return set()
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return set()
    if not isinstance(data, list):
        return set()
    return {str(item) for item in data if str(item) in ALL_SCHOOL_MODULES}


async def school_module_codes(db: AsyncSession, org: Organisation) -> set[str]:
    from app.services.school_modules import legacy_codes_for_school

    if await _demo_open(db, org):
        return set(ALL_SCHOOL_MODULES)
    return await legacy_codes_for_school(db, org)


async def school_has_module(db: AsyncSession, org: Organisation, module_code: str) -> bool:
    return module_code in await school_module_codes(db, org)


async def require_school_module(db: AsyncSession, org: Organisation, module_code: str) -> None:
    if await school_has_module(db, org, module_code):
        return
    raise HTTPException(
        status_code=403,
        detail={"code": "module_not_in_package", "module": module_code},
    )


def public_package_payload(pkg: SubscriptionPackage) -> dict:
    catalog = catalog_by_code().get((pkg.code or "").strip().lower())
    modules = list(catalog["modules"]) if catalog else sorted(modules_for_package(pkg))
    return {
        "code": pkg.code,
        "name": pkg.name,
        "description": pkg.description,
        "price_gbp": float(pkg.price_gbp or 0),
        "billing_period": pkg.billing_period,
        "max_students": pkg.max_students,
        "modules": modules,
        "options": _package_options(pkg),
    }


async def ensure_school_packages(db: AsyncSession) -> None:
    await grandfather_live_subscriptions(db)
    for row in PACKAGE_CATALOG:
        existing = (
            await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == row["code"]))
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                SubscriptionPackage(
                    code=row["code"],
                    name=row["name"],
                    description=row["description"],
                    price_gbp=row["price_gbp"],
                    billing_period=row.get("billing_period") or "year",
                    max_students=row["max_students"],
                    options_json=json.dumps(row["options"]),
                    is_active=True,
                    sort_order=row["sort_order"],
                )
            )
            continue
        existing.name = row["name"]
        existing.description = row["description"]
        existing.max_students = row["max_students"]
        existing.options_json = json.dumps(row["options"])
        existing.billing_period = row.get("billing_period") or existing.billing_period or "year"
        existing.is_active = True
        existing.sort_order = row["sort_order"]
    for code in ("starter_50", "growth_200", "pro_unlimited"):
        old = (
            await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == code))
        ).scalar_one_or_none()
        if old is not None:
            old.is_active = False
    await db.commit()
    from app.services.billing import ensure_billing_rates, list_rates

    await ensure_billing_rates(db)
    rates = {row.code: row.price_gbp for row in await list_rates(db)}
    packages = (await db.execute(select(SubscriptionPackage))).scalars().all()
    for pkg in packages:
        if pkg.code in rates:
            pkg.price_gbp = rates[pkg.code]
    await db.commit()


async def grandfather_live_subscriptions(db: AsyncSession) -> None:
    rows = (await db.execute(select(SchoolSubscription))).scalars().all()
    for sub in rows:
        if getattr(sub, "grandfather_modules_json", None):
            continue
        # Keep modules for Active/Trial rows even after renews_on. An empty
        # grandfather list is sticky, and a later renewal must not drop Starter fees.
        if (sub.status or "") not in ("Active", "Trial"):
            sub.grandfather_modules_json = json.dumps([])
            continue
        pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
        flags: list[str] = []
        paid = pkg is not None and (pkg.code or "") != "free_listing" and float(pkg.price_gbp or 0) > 0
        if paid or (sub.package_id is None and float(sub.amount_gbp or 0) > 0):
            flags.append("hr_finance")
        opts = set(_package_options(pkg))
        code = (pkg.code or "") if pkg else ""
        if code == "starter_50" or "fees" in opts:
            flags.append("fees")
        if "online_classes" in opts:
            flags.append("classroom")
        if "interactive_learning" in opts:
            flags.append("study")
        if "quran" in opts:
            flags.append("quran")
        sub.grandfather_modules_json = json.dumps(sorted(set(flags)))


async def activate_school_package(
    db: AsyncSession,
    org: Organisation,
    pkg: SubscriptionPackage,
    *,
    status: str = "Active",
    renews_on: str | None = None,
    stripe_subscription_id: str | None = None,
    stripe_customer_id: str | None = None,
) -> SchoolSubscription:
    sub = await _latest_subscription(db, org.id)
    if sub is None:
        sub = SchoolSubscription(organisation_id=org.id)
        db.add(sub)
    sub.package_id = pkg.id
    sub.plan = pkg.name
    sub.amount_gbp = pkg.price_gbp
    sub.status = status
    sub.renews_on = renews_on or (date.today() + timedelta(days=365)).isoformat()
    if stripe_subscription_id:
        sub.stripe_subscription_id = stripe_subscription_id
    if stripe_customer_id:
        sub.stripe_customer_id = stripe_customer_id
    if not getattr(sub, "grandfather_modules_json", None):
        sub.grandfather_modules_json = json.dumps([])
    return sub
