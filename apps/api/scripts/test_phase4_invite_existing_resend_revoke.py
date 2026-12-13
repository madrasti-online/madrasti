"""Phase 4: existing-account invite accept + resend/revoke for school/parent/teacher/student."""
from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path
from unittest.mock import patch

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
        ParentInvite,
        SchoolInvite,
        StudentInvite,
        StudentProfile,
        TeacherInvite,
        User,
    )
    from app.modules.academic import register as academic
    from app.modules.onboarding import register as onboarding

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="Phase4 School", slug="phase4-school", management_demo=True)
        db.add(school)
        await db.flush()
        platform = User(
            email="platform@example.com",
            full_name="Platform",
            password_hash=hash_password("password123"),
            global_role=GlobalRole.platform_admin,
        )
        admin = User(
            email="admin@example.com",
            full_name="Admin",
            password_hash=hash_password("password123"),
        )
        existing_parent = User(
            email="existing-parent@example.com",
            full_name="Existing Parent",
            password_hash=hash_password("password123"),
        )
        existing_staff = User(
            email="existing-staff@example.com",
            full_name="Existing Staff",
            password_hash=hash_password("password123"),
        )
        existing_school = User(
            email="existing-school@example.com",
            full_name="Existing School User",
            password_hash=hash_password("password123"),
        )
        existing_student = User(
            email="existing-student@example.com",
            full_name="Existing Student",
            password_hash=hash_password("password123"),
        )
        db.add_all(
            [platform, admin, existing_parent, existing_staff, existing_school, existing_student]
        )
        await db.flush()
        db.add(Membership(user_id=admin.id, organisation_id=school.id, role=R.school_admin))
        group = ClassGroup(
            organisation_id=school.id,
            name="Year 4",
            teacher_user_id=None,
            status="Active",
        )
        db.add(group)
        await db.flush()
        pupil = StudentProfile(
            organisation_id=school.id,
            full_name="Pupil Phase4",
            guardian_email="guardian@example.com",
            status="Active",
        )
        db.add(pupil)
        await db.flush()
        db.add(Enrollment(class_group_id=group.id, student_id=pupil.id, status="Active"))
        ids = {
            "school": school.id,
            "platform": platform.id,
            "admin": admin.id,
            "existing_parent": existing_parent.id,
            "existing_staff": existing_staff.id,
            "existing_school": existing_school.id,
            "existing_student": existing_student.id,
            "pupil": pupil.id,
        }

    app = FastAPI()
    academic_routes = APIRouter()
    onboarding_routes = APIRouter()
    academic(academic_routes)
    onboarding(onboarding_routes)
    app.include_router(academic_routes, prefix="/modules/academic")
    app.include_router(onboarding_routes, prefix="/modules/onboarding")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    with (
        patch("app.modules.academic.send_template", return_value=None),
        patch("app.modules.onboarding.send_email", return_value={"ok": True}),
        patch(
            "app.modules.onboarding.resolve_from_address",
            return_value="hello@example.com",
        ),
        patch(
            "app.modules.onboarding.smtp_config_for_mailbox",
            return_value=None,
        ),
    ):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as http:

            async def req(method: str, url: str, *, uid: int | None = None, code: int = 200, **kw):
                headers = hdr(uid) if uid is not None else {}
                r = await http.request(method, url, headers=headers, **kw)
                assert r.status_code == code, (method, url, r.status_code, r.text)
                if r.content:
                    return r.json()
                return None

            # --- Parent: existing account accept + resend/revoke ---
            parent_inv = await req(
                "POST",
                "/modules/academic/parent-invites",
                uid=ids["admin"],
                code=201,
                json={
                    "email": "existing-parent@example.com",
                    "parent_name": "Existing Parent",
                    "send_email": True,
                },
            )
            lookup_p = await req(
                "GET",
                f"/modules/academic/parent-invites/lookup?code={parent_inv['short_code']}",
            )
            assert lookup_p["account_exists"] is True
            accept_p = await req(
                "POST",
                "/modules/academic/parent-invites/accept",
                code=201,
                json={
                    "code": parent_inv["short_code"],
                    "full_name": "Existing Parent",
                },
            )
            assert accept_p["user"]["id"] == ids["existing_parent"]
            async with Session() as db:
                mem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.user_id == ids["existing_parent"],
                            Membership.organisation_id == ids["school"],
                            Membership.role == R.parent,
                        )
                    )
                ).scalar_one_or_none()
                assert mem is not None

            parent_pending = await req(
                "POST",
                "/modules/academic/parent-invites",
                uid=ids["admin"],
                code=201,
                json={"email": "parent-pending@example.com", "send_email": True},
            )
            resent_p = await req(
                "POST",
                f"/modules/academic/parent-invites/{parent_pending['id']}/resend",
                uid=ids["admin"],
            )
            assert resent_p["ok"] is True
            revoked_p = await req(
                "POST",
                f"/modules/academic/parent-invites/{parent_pending['id']}/revoke",
                uid=ids["admin"],
            )
            assert revoked_p["status"] == "revoked"
            async with Session() as db:
                row = await db.get(ParentInvite, parent_pending["id"])
                assert row is not None and row.status == "revoked"

            # --- Teacher: existing account accept + resend/revoke ---
            teacher_inv = await req(
                "POST",
                "/modules/academic/teacher-invites",
                uid=ids["admin"],
                code=201,
                json={
                    "email": "existing-staff@example.com",
                    "teacher_name": "Existing Staff",
                    "role": "teacher",
                    "send_email": True,
                },
            )
            lookup_t = await req(
                "GET",
                f"/modules/academic/teacher-invites/lookup?code={teacher_inv['short_code']}",
            )
            assert lookup_t["account_exists"] is True
            accept_t = await req(
                "POST",
                "/modules/academic/teacher-invites/accept",
                code=201,
                json={
                    "code": teacher_inv["short_code"],
                    "full_name": "Existing Staff",
                },
            )
            assert accept_t["user"]["id"] == ids["existing_staff"]
            async with Session() as db:
                mem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.user_id == ids["existing_staff"],
                            Membership.organisation_id == ids["school"],
                            Membership.role == R.teacher,
                        )
                    )
                ).scalar_one_or_none()
                assert mem is not None

            teacher_pending = await req(
                "POST",
                "/modules/academic/teacher-invites",
                uid=ids["admin"],
                code=201,
                json={"email": "teacher-pending@example.com", "send_email": True},
            )
            await req(
                "POST",
                f"/modules/academic/teacher-invites/{teacher_pending['id']}/resend",
                uid=ids["admin"],
            )
            revoked_t = await req(
                "POST",
                f"/modules/academic/teacher-invites/{teacher_pending['id']}/revoke",
                uid=ids["admin"],
            )
            assert revoked_t["status"] == "revoked"
            async with Session() as db:
                row = await db.get(TeacherInvite, teacher_pending["id"])
                assert row is not None and row.status == "revoked"

            # --- Student: existing account accept + resend/revoke ---
            student_inv = await req(
                "POST",
                "/modules/academic/student-invites",
                uid=ids["admin"],
                code=201,
                json={
                    "student_id": ids["pupil"],
                    "email": "existing-student@example.com",
                    "send_email": True,
                },
            )
            lookup_s = await req(
                "GET",
                f"/modules/academic/student-invites/lookup?code={student_inv['short_code']}",
            )
            assert lookup_s["account_exists"] is True
            accept_s = await req(
                "POST",
                "/modules/academic/student-invites/accept",
                code=201,
                json={
                    "code": student_inv["short_code"],
                    "full_name": "Existing Student",
                },
            )
            assert accept_s["user"]["id"] == ids["existing_student"]
            assert accept_s["student_user_id"] == ids["existing_student"]
            async with Session() as db:
                pupil = await db.get(StudentProfile, ids["pupil"])
                assert pupil is not None and pupil.user_id == ids["existing_student"]
                mem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.user_id == ids["existing_student"],
                            Membership.organisation_id == ids["school"],
                            Membership.role == R.student,
                        )
                    )
                ).scalar_one_or_none()
                assert mem is not None

            # new pupil for pending student invite resend/revoke
            async with Session.begin() as db:
                pupil2 = StudentProfile(
                    organisation_id=ids["school"],
                    full_name="Pupil Two",
                    status="Active",
                )
                db.add(pupil2)
                await db.flush()
                pupil2_id = pupil2.id
            student_pending = await req(
                "POST",
                "/modules/academic/student-invites",
                uid=ids["admin"],
                code=201,
                json={
                    "student_id": pupil2_id,
                    "email": "student-pending@example.com",
                    "send_email": True,
                },
            )
            await req(
                "POST",
                f"/modules/academic/student-invites/{student_pending['id']}/resend",
                uid=ids["admin"],
            )
            revoked_s = await req(
                "POST",
                f"/modules/academic/student-invites/{student_pending['id']}/revoke",
                uid=ids["admin"],
            )
            assert revoked_s["status"] == "revoked"
            async with Session() as db:
                row = await db.get(StudentInvite, student_pending["id"])
                assert row is not None and row.status == "revoked"

            # --- School: existing account accept + resend/revoke ---
            school_inv = await req(
                "POST",
                "/modules/onboarding/school-invites",
                uid=ids["platform"],
                code=201,
                json={
                    "email": "existing-school@example.com",
                    "contact_name": "Existing School User",
                    "school_name_hint": "Linked Academy",
                    "purpose": "register",
                    "send_email": True,
                },
            )
            lookup_school = await req(
                "GET",
                f"/modules/onboarding/school-invites/lookup?code={school_inv['short_code']}",
            )
            assert lookup_school["account_exists"] is True
            accept_school = await req(
                "POST",
                "/modules/onboarding/school-invites/accept",
                code=201,
                json={
                    "code": school_inv["short_code"],
                    "full_name": "Existing School User",
                    "school_name": "Linked Academy",
                    "city": "London",
                    "country_code": "GB",
                    "currency": "gbp",
                    "dsl_full_name": "DSL Person",
                    "dsl_position": "Head",
                    "dsl_email": "dsl@example.com",
                    "dsl_phone": "+441234567890",
                    "dsl_confirmed": True,
                },
            )
            assert accept_school["user"]["id"] == ids["existing_school"]
            org_id = accept_school["organisation"]["id"]
            async with Session() as db:
                mem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.user_id == ids["existing_school"],
                            Membership.organisation_id == org_id,
                            Membership.role == R.school_admin,
                        )
                    )
                ).scalar_one_or_none()
                assert mem is not None

            school_pending = await req(
                "POST",
                "/modules/onboarding/school-invites",
                uid=ids["platform"],
                code=201,
                json={
                    "email": "school-pending@example.com",
                    "purpose": "register",
                    "send_email": True,
                },
            )
            await req(
                "POST",
                f"/modules/onboarding/school-invites/{school_pending['id']}/resend",
                uid=ids["platform"],
            )
            revoked_school = await req(
                "POST",
                f"/modules/onboarding/school-invites/{school_pending['id']}/revoke",
                uid=ids["platform"],
            )
            assert revoked_school["status"] == "revoked"
            async with Session() as db:
                row = await db.get(SchoolInvite, school_pending["id"])
                assert row is not None and row.status == "revoked"

    print(
        "PASS: phase 4 existing-account accept + resend/revoke "
        "(parent/teacher/student/school)"
    )


if __name__ == "__main__":
    asyncio.run(run())
