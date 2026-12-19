"""Phase 2: package gates, grandfathering, caps, parent routes, org selection."""
from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///:memory:",
    ENVIRONMENT="test",
    HUB_PUBLIC_URL="https://madrasti.online",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


async def run() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI

    from app.api.v1.auth import router as auth_router
    from app.api.v1.modules_api import router as modules_router
    from app.api.v1.pricing import router as pricing_router
    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        GlobalRole,
        Membership,
        MembershipRole as R,
        Organisation,
        SchoolSubscription,
        StudentProfile,
        SubscriptionPackage,
        User,
    )
    from app.modules.academic import register as academic
    from app.modules.fees import register as fees
    from app.modules.hr_finance import register as hr_finance
    from app.modules.learning import register as learning
    from app.modules.quran.personal import register_personal_routes
    from app.modules.self_study import register as self_study
    from app.services.school_packages import ensure_school_packages
    import app.models  # noqa: F401
    import app.modules.quran  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    from sqlalchemy import select

    async with Session() as db:
        await ensure_school_packages(db)

    async with Session.begin() as db:
        packages = {
            p.code: p
            for p in (await db.execute(select(SubscriptionPackage))).scalars().all()
        }
        packages["starter_50"].max_students = 1
        starter = Organisation(name="Starter School", slug="starter-school")
        growth = Organisation(name="Growth School", slug="growth-school")
        listing = Organisation(name="Listing School", slug="listing-school")
        grand = Organisation(name="Grandfather School", slug="grand-school")
        db.add_all([starter, growth, listing, grand])
        await db.flush()
        renew = (date.today() + timedelta(days=20)).isoformat()
        db.add_all(
            [
                SchoolSubscription(
                    organisation_id=starter.id,
                    package_id=packages["starter_50"].id,
                    plan="starter",
                    amount_gbp=Decimal("39"),
                    status="Active",
                    renews_on=renew,
                    grandfather_modules_json=json.dumps([]),
                ),
                SchoolSubscription(
                    organisation_id=growth.id,
                    package_id=packages["growth_200"].id,
                    plan="growth",
                    amount_gbp=Decimal("79"),
                    status="Active",
                    renews_on=renew,
                    grandfather_modules_json=json.dumps([]),
                ),
                SchoolSubscription(
                    organisation_id=listing.id,
                    package_id=packages["free_listing"].id,
                    plan="free",
                    amount_gbp=Decimal("0"),
                    status="Active",
                    renews_on=renew,
                    grandfather_modules_json=json.dumps([]),
                ),
                SchoolSubscription(
                    organisation_id=grand.id,
                    package_id=packages["starter_50"].id,
                    plan="starter",
                    amount_gbp=Decimal("39"),
                    status="Active",
                    renews_on=renew,
                    grandfather_modules_json=json.dumps(["fees", "hr_finance"]),
                ),
            ]
        )
        parent = User(email="p2-parent@example.com", full_name="Parent", password_hash=hash_password("password123"))
        starter_admin = User(email="p2-starter@example.com", full_name="Starter Admin", password_hash=hash_password("password123"))
        growth_admin = User(email="p2-growth@example.com", full_name="Growth Admin", password_hash=hash_password("password123"))
        listing_admin = User(email="p2-list@example.com", full_name="List Admin", password_hash=hash_password("password123"))
        grand_admin = User(email="p2-grand@example.com", full_name="Grand Admin", password_hash=hash_password("password123"))
        learner = User(email="p2-learn@example.com", full_name="Learner", password_hash=hash_password("password123"))
        multi = User(email="p2-multi@example.com", full_name="Multi", password_hash=hash_password("password123"))
        db.add_all([parent, starter_admin, growth_admin, listing_admin, grand_admin, learner, multi])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=parent.id, organisation_id=starter.id, role=R.parent),
                Membership(user_id=starter_admin.id, organisation_id=starter.id, role=R.school_admin),
                Membership(user_id=growth_admin.id, organisation_id=growth.id, role=R.school_admin),
                Membership(user_id=listing_admin.id, organisation_id=listing.id, role=R.school_admin),
                Membership(user_id=grand_admin.id, organisation_id=grand.id, role=R.school_admin),
                Membership(user_id=multi.id, organisation_id=starter.id, role=R.teacher),
                Membership(user_id=multi.id, organisation_id=growth.id, role=R.teacher),
            ]
        )
        db.add(
            StudentProfile(
                organisation_id=starter.id,
                full_name="Starter Child",
                guardian_email=parent.email,
                parent_user_id=parent.id,
                status="Active",
            )
        )
        ids = {
            "parent": parent.id,
            "starter_admin": starter_admin.id,
            "growth_admin": growth_admin.id,
            "listing_admin": listing_admin.id,
            "grand_admin": grand_admin.id,
            "learner": learner.id,
            "multi": multi.id,
            "starter": starter.id,
            "growth": growth.id,
        }

    app = FastAPI()
    app.include_router(auth_router)
    app.include_router(modules_router, prefix="/api/v1")
    app.include_router(pricing_router, prefix="/api/v1")
    academic_routes = APIRouter()
    academic(academic_routes)
    app.include_router(academic_routes, prefix="/modules/academic")
    learning_routes = APIRouter()
    learning(learning_routes)
    app.include_router(learning_routes, prefix="/modules/learning")
    fees_routes = APIRouter()
    fees(fees_routes)
    app.include_router(fees_routes, prefix="/modules/fees")
    hr_routes = APIRouter()
    hr_finance(hr_routes)
    app.include_router(hr_routes, prefix="/modules/hr_finance")
    quran_routes = APIRouter()
    register_personal_routes(quran_routes)
    app.include_router(quran_routes, prefix="/modules/quran")
    ss_routes = APIRouter()
    self_study(ss_routes)
    app.include_router(ss_routes, prefix="/modules/self_study")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:

        async def req(method: str, url: str, *, uid: int | None = None, code: int = 200, **kw):
            headers = hdr(uid) if uid is not None else {}
            r = await http.request(method, url, headers=headers, **kw)
            assert r.status_code == code, (method, url, r.status_code, r.text)
            return r.json() if r.content else None

        catalog = await req("GET", "/api/v1/pricing/school-packages")
        codes = [row["code"] for row in catalog]
        assert codes == ["free_listing", "starter_50", "growth_200", "pro_unlimited"]
        assert all("admissions" not in row["modules"] for row in catalog)
        starter_pkg = next(row for row in catalog if row["code"] == "starter_50")
        assert "fees" not in starter_pkg["modules"]
        assert float(starter_pkg["price_gbp"]) == 39

        await req("GET", "/modules/academic/classes", uid=ids["listing_admin"], code=403)
        classes = await req("GET", "/modules/academic/classes", uid=ids["starter_admin"])
        assert isinstance(classes, list)
        await req("GET", "/modules/learning/homework", uid=ids["starter_admin"])
        fees_denied = await http.get("/modules/fees/invoices", headers=hdr(ids["starter_admin"]))
        if fees_denied.status_code == 404:
            fees_denied = await http.get("/modules/fees", headers=hdr(ids["starter_admin"]))
        assert fees_denied.status_code == 403, fees_denied.text
        hr_denied = await http.get("/modules/hr_finance/overview", headers=hdr(ids["starter_admin"]))
        assert hr_denied.status_code in (403, 404), hr_denied.text
        if hr_denied.status_code == 404:
            hr_denied = await http.get("/modules/hr_finance/dashboard", headers=hdr(ids["starter_admin"]))
            assert hr_denied.status_code == 403, hr_denied.text

        fees_ok = await http.get("/modules/fees/invoices", headers=hdr(ids["growth_admin"]))
        if fees_ok.status_code == 404:
            fees_ok = await http.get("/modules/fees", headers=hdr(ids["growth_admin"]))
        assert fees_ok.status_code == 200, fees_ok.text
        fees_grand = await http.get("/modules/fees/invoices", headers=hdr(ids["grand_admin"]))
        if fees_grand.status_code == 404:
            fees_grand = await http.get("/modules/fees", headers=hdr(ids["grand_admin"]))
        assert fees_grand.status_code == 200, fees_grand.text
        hr_grand = await http.get("/modules/hr_finance/overview", headers=hdr(ids["grand_admin"]))
        if hr_grand.status_code == 404:
            hr_grand = await http.get("/modules/hr_finance/dashboard", headers=hdr(ids["grand_admin"]))
        assert hr_grand.status_code == 200, hr_grand.text

        kids = await req("GET", "/modules/academic/parent/children", uid=ids["parent"])
        assert any(row["full_name"] == "Starter Child" for row in kids)

        me_parent = await req("GET", "/api/v1/modules/me", uid=ids["parent"])
        assert "modules" in me_parent
        await req("GET", "/api/v1/modules/me", uid=ids["multi"], code=400)
        me_multi = await req("GET", f"/api/v1/modules/me?organisation_id={ids['growth']}", uid=ids["multi"])
        assert me_multi["organisation_id"] == ids["growth"]
        assert "fees" in me_multi["modules"]

        personal = await http.get("/modules/quran/me/status", headers=hdr(ids["learner"]))
        assert personal.status_code in (200, 404)
        ss = await http.get("/modules/self_study/status", headers=hdr(ids["learner"]))
        assert ss.status_code in (200, 404)

        cap = await http.post(
            "/modules/academic/students",
            headers=hdr(ids["starter_admin"]),
            json={"first_name": "Cap", "last_name": "Child", "guardian_email": "cap@example.com", "status": "Active"},
        )
        assert cap.status_code == 403, cap.text
        detail = cap.json().get("detail")
        assert isinstance(detail, dict) and detail.get("code") == "student_cap_reached"

    print("phase2 school gating ok")


if __name__ == "__main__":
    asyncio.run(run())
