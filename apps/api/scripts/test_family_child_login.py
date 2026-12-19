"""Parent-owned child, username login, tutor booking child link, teacher assignment."""
from __future__ import annotations

import asyncio
import os
import sys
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
    from sqlalchemy import select

    from app.api.v1.auth import router as auth_router
    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        ClassGroup,
        GlobalRole,
        Membership,
        MembershipRole as R,
        Organisation,
        StudentProfile,
        TutorOffering,
        TutorProfile,
        User,
    )
    from app.modules.academic import register as academic
    from app.modules.ops import register as ops
    import app.modules.tutor_tools  # noqa: F401 — booking member table

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="Family School", slug="family-school", management_demo=True)
        db.add(school)
        await db.flush()
        admin = User(email="admin-fam@example.com", full_name="Admin", password_hash=hash_password("password123"))
        teacher = User(email="teacher-fam@example.com", full_name="Teacher", password_hash=hash_password("password123"))
        parent = User(
            email="parent-fam@example.com",
            full_name="Parent",
            password_hash=hash_password("password123"),
            global_role=GlobalRole.user,
        )
        tutor_user = User(email="tutor-fam@example.com", full_name="Tutor", password_hash=hash_password("password123"))
        db.add_all([admin, teacher, parent, tutor_user])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=admin.id, organisation_id=school.id, role=R.school_admin),
                Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher),
                Membership(user_id=parent.id, organisation_id=school.id, role=R.parent),
            ]
        )
        profile = TutorProfile(user_id=tutor_user.id, display_name="Tutor Fam", slug="tutor-fam")
        db.add(profile)
        await db.flush()
        offering = TutorOffering(tutor_profile_id=profile.id, title="Arabic 1:1", status="Live", price_gbp=20)
        db.add(offering)
        pupil = StudentProfile(
            organisation_id=school.id,
            full_name="School Child",
            guardian_email=parent.email,
            status="Active",
        )
        db.add(pupil)
        await db.flush()
        ids = {
            "admin": admin.id,
            "teacher": teacher.id,
            "parent": parent.id,
            "pupil": pupil.id,
            "offering": offering.id,
            "school": school.id,
        }

    app = FastAPI()
    app.include_router(auth_router)
    academic_routes = APIRouter()
    academic(academic_routes)
    app.include_router(academic_routes, prefix="/modules/academic")
    ops_routes = APIRouter()
    ops(ops_routes)
    app.include_router(ops_routes, prefix="/modules/ops")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:

        async def req(method: str, url: str, *, uid: int | None = None, code: int = 200, **kw):
            headers = hdr(uid) if uid is not None else {}
            r = await http.request(method, url, headers=headers, **kw)
            assert r.status_code == code, (method, url, r.status_code, r.text)
            return r.json() if r.content else None

        created = await req(
            "POST",
            "/modules/academic/parent/family-children",
            uid=ids["parent"],
            code=201,
            json={"full_name": "Home Child", "username": "home.child", "password": "password123"},
        )
        assert created["username"] == "home.child"

        login = await req(
            "POST",
            "/auth/login",
            json={"email": "home.child", "password": "password123"},
        )
        me = await http.get("/auth/me", headers={"Authorization": "Bearer " + login["access_token"]})
        assert me.status_code == 200, me.text
        roles = {m["role"] for m in me.json()["memberships"]}
        assert "student" in roles
        assert me.json()["username"] == "home.child"

        kids = await req("GET", "/modules/academic/parent/children", uid=ids["parent"])
        assert any(k["id"] == ids["pupil"] for k in kids)

        school_login = await req(
            "POST",
            f"/modules/academic/parent/children/{ids['pupil']}/login",
            uid=ids["parent"],
            code=201,
            json={"username": "school.child", "password": "password123", "create_new": True},
        )
        assert school_login["username"] == "school.child"

        family = await req("GET", "/modules/academic/parent/family-children", uid=ids["parent"])
        home = next(c for c in family if c["username"] == "home.child")

        booking = await req(
            "POST",
            "/modules/ops/parent/bookings",
            uid=ids["parent"],
            code=201,
            json={"offering_id": ids["offering"], "family_child_id": home["id"], "requested_slot": "Sat 10:00"},
        )
        assert booking["status"] == "Pending"

        courses = await req("GET", "/modules/ops/parent/courses", uid=ids["parent"])
        assert any(row["student"] == "Home Child" and row["year_label"] == "Tutor" for row in courses)

        await req(
            "POST",
            "/modules/academic/classes",
            uid=ids["admin"],
            code=400,
            json={"name": "No teacher"},
        )
        klass = await req(
            "POST",
            "/modules/academic/classes",
            uid=ids["admin"],
            code=201,
            json={"name": "Year 3", "teacher_user_id": ids["teacher"]},
        )
        assert klass["teacher_user_id"] == ids["teacher"]

        await req(
            "POST",
            "/modules/academic/students",
            uid=ids["admin"],
            code=400,
            json={"first_name": "No", "last_name": "Parent"},
        )

    print("family child login ok")


if __name__ == "__main__":
    asyncio.run(run())
