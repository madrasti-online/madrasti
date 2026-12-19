"""Phase 1: identity backfill, child linking, join-code, PIN, assistants, org selection."""
from __future__ import annotations

import asyncio
import json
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
        FamilyChild,
        GlobalRole,
        Membership,
        MembershipRole as R,
        Organisation,
        SchoolStaffProfile,
        StudentProfile,
        User,
    )
    from app.modules.academic import register as academic
    from app.modules.learning import register as learning
    from app.modules.school_tools import register as school_tools
    import app.models  # noqa: F401

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school_a = Organisation(
            name="Alpha School",
            slug="alpha-school",
            management_demo=True,
            join_code="ALPHA1",
            parent_link_password_hash=hash_password("link-pass"),
        )
        school_b = Organisation(name="Beta School", slug="beta-school", management_demo=True, join_code="BETA11")
        db.add_all([school_a, school_b])
        await db.flush()
        parent = User(email="p1-parent@example.com", full_name="Parent One", password_hash=hash_password("password123"))
        admin = User(email="p1-admin@example.com", full_name="Admin One", password_hash=hash_password("password123"))
        teacher = User(email="p1-teacher@example.com", full_name="Teacher One", password_hash=hash_password("password123"))
        assistant = User(email="p1-asst@example.com", full_name="Assistant One", password_hash=hash_password("password123"))
        multi = User(email="p1-multi@example.com", full_name="Multi Staff", password_hash=hash_password("password123"))
        db.add_all([parent, admin, teacher, assistant, multi])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=parent.id, organisation_id=school_a.id, role=R.parent),
                Membership(user_id=admin.id, organisation_id=school_a.id, role=R.school_admin),
                Membership(user_id=teacher.id, organisation_id=school_a.id, role=R.teacher),
                Membership(user_id=assistant.id, organisation_id=school_a.id, role=R.assistant),
                Membership(user_id=multi.id, organisation_id=school_a.id, role=R.teacher),
                Membership(user_id=multi.id, organisation_id=school_b.id, role=R.teacher),
            ]
        )
        db.add(
            SchoolStaffProfile(
                organisation_id=school_a.id,
                user_id=assistant.id,
                assistant_tasks_json=json.dumps(["attendance"]),
            )
        )
        home = FamilyChild(parent_user_id=parent.id, full_name="Home Child")
        db.add(home)
        await db.flush()
        owned = StudentProfile(
            organisation_id=school_a.id,
            full_name="Owned Child",
            guardian_email=parent.email,
            parent_user_id=parent.id,
            status="Active",
        )
        pending = StudentProfile(
            organisation_id=school_a.id,
            full_name="Pending Child",
            guardian_email="pending@link.madrasti",
            status="Active",
        )
        open_row = StudentProfile(
            organisation_id=school_a.id,
            full_name="Open Child",
            guardian_email="unassigned",
            status="Active",
        )
        db.add_all([owned, pending, open_row])
        await db.flush()
        klass = ClassGroup(
            organisation_id=school_a.id,
            name="Year 4",
            teacher_user_id=teacher.id,
            assistant_user_id=assistant.id,
        )
        db.add(klass)
        await db.flush()
        ids = {
            "parent": parent.id,
            "admin": admin.id,
            "teacher": teacher.id,
            "assistant": assistant.id,
            "multi": multi.id,
            "school_a": school_a.id,
            "school_b": school_b.id,
            "home": home.id,
            "owned": owned.id,
            "pending": pending.id,
            "open": open_row.id,
            "class": klass.id,
        }

    app = FastAPI()

    @app.middleware("http")
    async def org_query(request, call_next):
        from app.services.staff_org import reset_request_organisation_id, set_request_organisation_id

        raw = request.query_params.get("organisation_id")
        token = set_request_organisation_id(int(raw) if raw and raw.isdigit() else None)
        try:
            return await call_next(request)
        finally:
            reset_request_organisation_id(token)

    app.include_router(auth_router)
    academic_routes = APIRouter()
    academic(academic_routes)
    app.include_router(academic_routes, prefix="/modules/academic")
    learning_routes = APIRouter()
    learning(learning_routes)
    app.include_router(learning_routes, prefix="/modules/learning")
    tools_routes = APIRouter()
    school_tools(tools_routes)
    app.include_router(tools_routes, prefix="/modules/school_tools")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:

        async def req(method: str, url: str, *, uid: int | None = None, code: int = 200, **kw):
            headers = hdr(uid) if uid is not None else {}
            r = await http.request(method, url, headers=headers, **kw)
            assert r.status_code == code, (method, url, r.status_code, r.text)
            return r.json() if r.content else None

        me = await req("GET", "/auth/me", uid=ids["parent"])
        assert me["account_kind"] == "parent"
        assert "school" in me["active_journeys"]

        await req("POST", "/auth/onboarding", uid=ids["parent"], json={"account_kind": "parent", "starting_journey": "quran"})
        me = await req("GET", "/auth/me", uid=ids["parent"])
        assert me["active_journeys"] == ["quran"]

        await req("POST", "/auth/parent-pin", uid=ids["parent"], json={"pin": "2468"})
        await req("POST", "/auth/parent-pin/verify", uid=ids["parent"], json={"pin": "2468"})
        for _ in range(5):
            await req("POST", "/auth/parent-pin/verify", uid=ids["parent"], json={"pin": "0000"}, code=403)
        await req("POST", "/auth/parent-pin/verify", uid=ids["parent"], json={"pin": "2468"}, code=429)

        login = await req(
            "POST",
            "/modules/academic/parent/family-children",
            uid=ids["parent"],
            code=201,
            json={"full_name": "Login Child", "username": "login.child", "password": "password123"},
        )
        family = await req("GET", "/modules/academic/parent/family-children", uid=ids["parent"])
        login_child = next(c for c in family if c["username"] == "login.child")
        status = await req(
            "GET",
            f"/modules/academic/parent/child-login/status?family_child_id={login_child['id']}",
            uid=ids["parent"],
        )
        assert status["has_login"] is True
        await req(
            "POST",
            "/modules/academic/parent/child-login/reset-password",
            uid=ids["parent"],
            json={"family_child_id": login_child["id"], "password": "newpass123"},
        )
        await req("POST", "/auth/login", json={"email": "login.child", "password": "newpass123"})

        conflict = await req(
            "POST",
            f"/modules/academic/parent/children/{ids['owned']}/login",
            uid=ids["parent"],
            code=409,
            json={"username": "owned.child", "password": "password123"},
        )
        assert conflict["detail"]["code"] == "needs_child_link_confirmation"
        linked = await req(
            "POST",
            f"/modules/academic/parent/children/{ids['owned']}/link",
            uid=ids["parent"],
            json={"create_new": True},
        )
        school_login = await req(
            "POST",
            f"/modules/academic/parent/children/{ids['owned']}/login",
            uid=ids["parent"],
            code=201,
            json={"username": "owned.child", "password": "password123"},
        )
        status = await req(
            "GET",
            f"/modules/academic/parent/child-login/status?student_id={ids['owned']}",
            uid=ids["parent"],
        )
        assert status["family_child_id"] == linked["family_child_id"]
        assert status["username"] == school_login["username"]

        joined = await req(
            "POST",
            "/modules/academic/join",
            uid=ids["parent"],
            json={"code": "ALPHA1", "link_password": "link-pass"},
        )
        assert joined["linked_children"] == 1
        kids = await req("GET", "/modules/academic/parent/children", uid=ids["parent"])
        names = {row["full_name"] for row in kids}
        assert "Owned Child" in names
        assert "Pending Child" not in names
        assert "Open Child" not in names

        async with Session.begin() as db:
            pending = await db.get(StudentProfile, ids["pending"])
            open_row = await db.get(StudentProfile, ids["open"])
            assert pending.parent_user_id is None
            assert (pending.guardian_email or "").lower() == "pending@link.madrasti"
            assert open_row.parent_user_id is None

        await req(
            "POST",
            "/modules/academic/join",
            uid=ids["parent"],
            json={"code": "ALPHA1", "link_password": "link-pass", "student_ids": [ids["pending"]]},
        )
        kids = await req("GET", "/modules/academic/parent/children", uid=ids["parent"])
        assert any(row["full_name"] == "Pending Child" for row in kids)

        await req("GET", "/modules/academic/classes", uid=ids["multi"], code=400)
        classes = await req("GET", f"/modules/academic/classes?organisation_id={ids['school_b']}", uid=ids["multi"])
        assert classes == [] or isinstance(classes, list)
        await req("GET", "/modules/school_tools/roster", uid=ids["multi"], code=400)
        roster = await req("GET", f"/modules/school_tools/roster?organisation_id={ids['school_a']}", uid=ids["multi"])
        assert "students" in roster

        await req(
            "POST",
            "/modules/academic/attendance/take",
            uid=ids["assistant"],
            code=201,
            json={"class_group_id": ids["class"]},
        )
        await req("GET", "/modules/academic/students", uid=ids["assistant"], code=403)
        await req("GET", "/modules/learning/homework", uid=ids["assistant"], code=403)
        await req("GET", "/modules/school_tools/fees", uid=ids["assistant"], code=403)

        asst_me = await req("GET", "/auth/me", uid=ids["assistant"])
        asst_membership = next(m for m in asst_me["memberships"] if m["role"] == "assistant")
        assert asst_membership["assistant_permissions"]["permissions"]["attendance"] is True
        assert asst_membership["assistant_permissions"]["permissions"]["homework"] is False

    print("phase1 unification ok")


if __name__ == "__main__":
    asyncio.run(run())
