"""Phase 1 regression: student invite creates User + MembershipRole.student + StudentProfile.user_id."""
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

    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        ClassGroup,
        Enrollment,
        GlobalRole,
        Membership,
        MembershipRole as R,
        Organisation,
        StudentInvite,
        StudentProfile,
        TutorProfile,
        User,
    )
    from app.modules.academic import register as academic

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="Phase1 School", slug="phase1-school", management_demo=True)
        db.add(school)
        await db.flush()
        admin = User(
            email="admin@example.com",
            full_name="Admin",
            password_hash=hash_password("password123"),
            global_role=GlobalRole.user,
        )
        teacher = User(
            email="teacher@example.com",
            full_name="Teacher",
            password_hash=hash_password("password123"),
        )
        parent = User(
            email="parent@example.com",
            full_name="Parent",
            password_hash=hash_password("password123"),
        )
        existing = User(
            email="existing@example.com",
            full_name="Existing",
            password_hash=hash_password("password123"),
        )
        tutor_user = User(
            email="tutor@example.com",
            full_name="Tutor",
            password_hash=hash_password("password123"),
        )
        db.add_all([admin, teacher, parent, existing, tutor_user])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=admin.id, organisation_id=school.id, role=R.school_admin),
                Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher),
                Membership(user_id=parent.id, organisation_id=school.id, role=R.parent),
                TutorProfile(user_id=tutor_user.id, display_name="Tutor", slug="tutor-phase1"),
            ]
        )
        group = ClassGroup(
            organisation_id=school.id,
            name="Year 5",
            teacher_user_id=teacher.id,
            status="Active",
        )
        db.add(group)
        await db.flush()
        pupil = StudentProfile(
            organisation_id=school.id,
            full_name="Layla Rahman",
            guardian_email=parent.email,
            status="Active",
        )
        other = StudentProfile(
            organisation_id=school.id,
            full_name="Other Child",
            guardian_email=parent.email,
            status="Active",
        )
        db.add_all([pupil, other])
        await db.flush()
        db.add(Enrollment(class_group_id=group.id, student_id=pupil.id, status="Active"))
        ids = {
            "school": school.id,
            "admin": admin.id,
            "teacher": teacher.id,
            "parent": parent.id,
            "existing": existing.id,
            "tutor": tutor_user.id,
            "pupil": pupil.id,
            "other": other.id,
            "group": group.id,
        }

    app = FastAPI()
    routes = APIRouter()
    academic(routes)
    app.include_router(routes, prefix="/modules/academic")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        async def req(method: str, url: str, *, uid: int | None = None, code: int = 200, **kw):
            headers = hdr(uid) if uid is not None else {}
            r = await http.request(method, url, headers=headers, **kw)
            assert r.status_code == code, (method, url, r.status_code, r.text)
            if r.content:
                return r.json()
            return None

        # Roster create path still leaves user_id empty
        created = await req(
            "POST",
            "/modules/academic/students",
            uid=ids["admin"],
            code=201,
            json={
                "first_name": "No",
                "last_name": "Login",
                "guardian_email": "parent@example.com",
                "class_group_id": ids["group"],
            },
        )
        assert created["has_login"] is False
        assert created.get("user_id") in (None, 0)

        # Teacher of the class can invite
        invite = await req(
            "POST",
            "/modules/academic/student-invites",
            uid=ids["teacher"],
            code=201,
            json={
                "student_id": ids["pupil"],
                "email": "layla@example.com",
                "send_email": False,
            },
        )
        assert invite["short_code"]
        assert invite["invite_url"].endswith(f"code={invite['short_code']}")
        assert "/invite/student" in invite["invite_url"]

        # Parent cannot use staff invite endpoint
        await req(
            "POST",
            "/modules/academic/student-invites",
            uid=ids["parent"],
            code=403,
            json={"student_id": ids["pupil"], "email": "x@example.com", "send_email": False},
        )

        # Tutor email rejected
        await req(
            "POST",
            "/modules/academic/student-invites",
            uid=ids["admin"],
            code=400,
            json={
                "student_id": ids["other"],
                "email": "tutor@example.com",
                "send_email": False,
            },
        )

        lookup = await req(
            "GET",
            f"/modules/academic/student-invites/lookup?code={invite['short_code']}",
            code=200,
        )
        assert lookup["email"] == "layla@example.com"
        assert lookup["account_exists"] is False

        accepted = await req(
            "POST",
            "/modules/academic/student-invites/accept",
            code=201,
            json={
                "code": invite["short_code"],
                "full_name": "Layla Rahman",
                "password": "studentpass1",
            },
        )
        assert accepted["student_id"] == ids["pupil"]
        assert accepted["student_user_id"]
        assert accepted["access_token"]

        async with Session() as db:
            pupil = await db.get(StudentProfile, ids["pupil"])
            assert pupil is not None
            assert pupil.user_id == accepted["student_user_id"]
            mem = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == pupil.user_id,
                        Membership.organisation_id == ids["school"],
                        Membership.role == R.student,
                    )
                )
            ).scalar_one_or_none()
            assert mem is not None
            inv = (
                await db.execute(
                    select(StudentInvite).where(StudentInvite.short_code == invite["short_code"])
                )
            ).scalar_one()
            assert inv.status == "accepted"

        # Second invite blocked — already has login
        await req(
            "POST",
            "/modules/academic/student-invites",
            uid=ids["admin"],
            code=400,
            json={
                "student_id": ids["pupil"],
                "email": "layla2@example.com",
                "send_email": False,
            },
        )

        # Parent mint for other child + existing account attach
        mint = await req(
            "POST",
            f"/modules/academic/parent/children/{ids['other']}/student-invite",
            uid=ids["parent"],
            code=201,
            json={"email": "existing@example.com", "send_email": False},
        )
        lookup2 = await req(
            "GET",
            f"/modules/academic/student-invites/lookup?code={mint['short_code']}",
        )
        assert lookup2["account_exists"] is True

        linked = await req(
            "POST",
            "/modules/academic/student-invites/accept",
            code=201,
            json={"code": mint["short_code"], "full_name": "Existing Student"},
        )
        assert linked["student_id"] == ids["other"]
        assert linked["student_user_id"] == ids["existing"]

        async with Session() as db:
            other = await db.get(StudentProfile, ids["other"])
            assert other is not None and other.user_id == ids["existing"]
            mem = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == ids["existing"],
                        Membership.role == R.student,
                    )
                )
            ).scalar_one_or_none()
            assert mem is not None

        children = await req("GET", "/modules/academic/parent/children", uid=ids["parent"])
        by_id = {c["id"]: c for c in children}
        assert by_id[ids["pupil"]]["has_login"] is True
        assert by_id[ids["other"]]["has_login"] is True

        # Stranger parent cannot mint
        await req(
            "POST",
            f"/modules/academic/parent/children/{ids['other']}/student-invite",
            uid=ids["teacher"],
            code=403,
            json={"email": "nope@example.com", "send_email": False},
        )

    print("PASS: student invite login links user_id + MembershipRole.student")


if __name__ == "__main__":
    asyncio.run(run())
