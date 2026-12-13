"""Phase 6: honest hub RBAC menus, mobile staff shell, teacher leave + notify."""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import date, timedelta
from pathlib import Path

os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///:memory:",
    ENVIRONMENT="test",
    HUB_PUBLIC_URL="https://madrasti.online",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ROOT = Path(__file__).resolve().parents[3]


def check_hub_static() -> None:
    menus = (ROOT / "apps/hub/src/data/dashboards.ts").read_text(encoding="utf-8")
    assert "school_manager:" in menus or "school_manager," in menus
    assert "school_accountant" in menus
    assert 'id: "leave"' in menus or '"leave"' in menus
    # Accountant must not get homework builder
    acct_start = menus.index("const school_accountant")
    acct_block = menus[acct_start : menus.index("\nconst admin")]
    assert "ilBuilder" not in acct_block
    assert "finance" in acct_block

    page = (ROOT / "apps/hub/src/routes/dashboard.$page.tsx").read_text(encoding="utf-8")
    assert "TeacherSchoolHome" in page
    assert "AssistantSchoolHome" in page
    assert 'SchoolLeave mode="self"' in page
    assert 'user.role === "school_manager"' in page
    assert 'user.role === "school_accountant"' in page

    auth = (ROOT / "apps/hub/src/lib/api-auth.ts").read_text(encoding="utf-8")
    assert 'return "school_manager"' in auth
    assert 'return "school_accountant"' in auth

    mobile_auth = (ROOT / "apps/mobile/src/auth/AuthContext.tsx").read_text(encoding="utf-8")
    assert "STAFF_MEMBERSHIP_ROLES" in mobile_auth
    assert 'set.add("staff")' in mobile_auth
    portal = (ROOT / "apps/mobile/src/components/StaffWebPortal.tsx").read_text(encoding="utf-8")
    assert "Use the web portal" in portal
    assert "school_admin" in mobile_auth or "STAFF_MEMBERSHIP_ROLES" in mobile_auth


async def check_leave_api() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI
    from sqlalchemy import select

    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        AppNotification,
        GlobalRole,
        LeaveRequest,
        Membership,
        MembershipRole as R,
        Organisation,
        User,
    )
    from app.modules.hr_finance import register as hr_finance

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="P6 School", slug="p6-school", management_demo=True)
        db.add(school)
        await db.flush()
        admin = User(email="admin6@example.com", full_name="Admin Six", password_hash=hash_password("password123"))
        teacher = User(email="teacher6@example.com", full_name="Teacher Six", password_hash=hash_password("password123"))
        other = User(email="other6@example.com", full_name="Other Six", password_hash=hash_password("password123"))
        db.add_all([admin, teacher, other])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=admin.id, organisation_id=school.id, role=R.school_admin),
                Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher),
                Membership(user_id=other.id, organisation_id=school.id, role=R.teacher),
            ]
        )
        await db.flush()
        ids = {"admin": admin.id, "teacher": teacher.id, "other": other.id, "org": school.id}

    app = FastAPI()
    routes = APIRouter()
    hr_finance(routes)
    app.include_router(routes, prefix="/modules/hr_finance")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    start = date.today() + timedelta(days=7)
    end = start + timedelta(days=1)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:

        async def req(method: str, url: str, *, uid: int, code: int = 200, **kw):
            r = await http.request(method, url, headers=hdr(uid), **kw)
            assert r.status_code == code, (method, url, r.status_code, r.text)
            if r.content:
                return r.json()
            return None

        # Teacher cannot request leave for someone else
        await req(
            "POST",
            "/modules/hr_finance/leave",
            uid=ids["teacher"],
            code=403,
            json={
                "user_id": ids["other"],
                "leave_type": "Annual Leave",
                "start_on": start.isoformat(),
                "end_on": end.isoformat(),
                "days": "1",
                "reason": "nope",
            },
        )

        created = await req(
            "POST",
            "/modules/hr_finance/leave",
            uid=ids["teacher"],
            code=201,
            json={
                "user_id": ids["teacher"],
                "leave_type": "Annual Leave",
                "start_on": start.isoformat(),
                "end_on": end.isoformat(),
                "days": "1",
                "reason": "Family",
            },
        )
        leave_id = created["id"]

        # Admin was notified of the request
        async with Session() as db:
            admin_notes = (
                await db.execute(
                    select(AppNotification).where(
                        AppNotification.user_id == ids["admin"],
                        AppNotification.kind == "leave_request",
                    )
                )
            ).scalars().all()
            assert admin_notes, "admin should get leave_request notification"

        # Teacher only sees own leave
        mine = await req("GET", "/modules/hr_finance/leave", uid=ids["teacher"])
        assert len(mine) == 1 and mine[0]["id"] == leave_id

        # Teacher cannot decide
        await req(
            "POST",
            f"/modules/hr_finance/leave/{leave_id}/decide?approve=true",
            uid=ids["teacher"],
            code=403,
        )

        # Admin decides → teacher notified
        decided = await req(
            "POST",
            f"/modules/hr_finance/leave/{leave_id}/decide?approve=true",
            uid=ids["admin"],
        )
        assert decided["status"] == "Approved"

        async with Session() as db:
            teacher_notes = (
                await db.execute(
                    select(AppNotification).where(
                        AppNotification.user_id == ids["teacher"],
                        AppNotification.kind == "leave_decision",
                    )
                )
            ).scalars().all()
            assert teacher_notes, "teacher should get leave_decision notification"
            row = await db.get(LeaveRequest, leave_id)
            assert row is not None and row.status == "Approved"


async def main() -> None:
    check_hub_static()
    await check_leave_api()
    print("PASS: phase 6 honest RBAC + leave notify")


if __name__ == "__main__":
    asyncio.run(main())
