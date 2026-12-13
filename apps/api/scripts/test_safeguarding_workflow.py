"""Safeguarding routing, permissions and unique references (synthetic data only)."""
from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///:memory:")
os.environ.setdefault("ENVIRONMENT", "test")


async def run() -> None:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from fastapi import FastAPI
    import httpx
    from sqlalchemy import select

    from app.core.deps import get_current_user
    from app.core.security import hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal, engine, get_db
    from app.models import (
        GlobalRole,
        Membership,
        MembershipRole,
        Organisation,
        OrgType,
        SafeguardingCase,
        SafeguardingOfficer,
        StudentProfile,
        User,
    )
    from app.modules.ops import safeguarding_routes

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    app = FastAPI()
    app.include_router(safeguarding_routes.router, prefix="/modules/ops")

    current: dict[str, User] = {}

    async def override_user():
        return current["user"]

    async def override_db():
        async with AsyncSessionLocal() as session:
            yield session

    app.dependency_overrides[get_current_user] = override_user
    app.dependency_overrides[get_db] = override_db

    async with AsyncSessionLocal() as db:
        org = Organisation(name="Test School", slug="sg-test-school", org_type=OrgType.school)
        other = Organisation(name="Other School", slug="sg-other", org_type=OrgType.school)
        admin = User(email="plat@test", full_name="Plat Admin", password_hash=hash_password("x"), global_role=GlobalRole.platform_admin)
        dsl = User(email="dsl@test", full_name="School DSL", password_hash=hash_password("x"))
        teacher = User(email="teach@test", full_name="Teacher", password_hash=hash_password("x"))
        accused = User(email="accused@test", full_name="Accused Staff", password_hash=hash_password("x"))
        parent = User(email="parent@test", full_name="Parent", password_hash=hash_password("x"))
        student = User(email="stu@test", full_name="Student", password_hash=hash_password("x"))
        tutor = User(email="tutor@test", full_name="Tutor", password_hash=hash_password("x"))
        plat_off = User(email="sgplat@test", full_name="Platform DSL", password_hash=hash_password("x"))
        db.add_all([org, other, admin, dsl, teacher, accused, parent, student, tutor, plat_off])
        await db.flush()
        pupil = StudentProfile(organisation_id=org.id, full_name="Child One", user_id=student.id)
        db.add(pupil)
        db.add_all(
            [
                Membership(user_id=dsl.id, organisation_id=org.id, role=MembershipRole.school_admin),
                Membership(user_id=teacher.id, organisation_id=org.id, role=MembershipRole.teacher),
                Membership(user_id=accused.id, organisation_id=org.id, role=MembershipRole.teacher),
                Membership(user_id=parent.id, organisation_id=org.id, role=MembershipRole.parent),
                Membership(user_id=student.id, organisation_id=org.id, role=MembershipRole.student),
                SafeguardingOfficer(
                    scope="school",
                    organisation_id=org.id,
                    user_id=dsl.id,
                    role="dsl",
                    full_name="School DSL",
                    email="dsl@test",
                    confirmed=True,
                    is_active=True,
                ),
                SafeguardingOfficer(
                    scope="platform",
                    organisation_id=None,
                    user_id=plat_off.id,
                    role="dsl",
                    full_name="Platform DSL",
                    email="sgplat@test",
                    confirmed=True,
                    is_active=True,
                ),
            ]
        )
        await db.commit()
        ids = {
            "org": org.id,
            "pupil": pupil.id,
            "dsl": dsl.id,
            "teacher": teacher.id,
            "accused": accused.id,
            "parent": parent.id,
            "student": student.id,
            "tutor": tutor.id,
            "plat": plat_off.id,
            "admin": admin.id,
        }
        users = {
            "dsl": dsl,
            "teacher": teacher,
            "accused": accused,
            "parent": parent,
            "student": student,
            "tutor": tutor,
            "plat": plat_off,
            "admin": admin,
        }

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:

        async def as_user(key: str, method: str, path: str, **kw):
            current["user"] = users[key]
            return await client.request(method, path, **kw)

        r = await as_user(
            "teacher",
            "POST",
            "/modules/ops/safeguarding/report",
            json={"category": "bullying", "summary": "Student reported unkind messages in class chat.", "student_id": ids["pupil"]},
        )
        assert r.status_code == 201, r.text
        school_case = r.json()
        assert school_case["ref_code"].startswith("SG-")
        teacher_list = await as_user("teacher", "GET", "/modules/ops/safeguarding")
        assert teacher_list.status_code == 403
        dsl_list = await as_user("dsl", "GET", "/modules/ops/safeguarding")
        assert dsl_list.status_code == 200 and any(c["ref_code"] == school_case["ref_code"] for c in dsl_list.json())

        r = await as_user(
            "parent",
            "POST",
            "/modules/ops/safeguarding/report",
            json={
                "category": "inappropriate_adult",
                "summary": "Concern about a teacher.",
                "involved_user_id": ids["accused"],
                "student_id": ids["pupil"],
            },
        )
        assert r.status_code == 201
        accused_case_id = r.json()["id"]
        accused_get = await as_user("accused", "GET", f"/modules/ops/safeguarding/{accused_case_id}")
        assert accused_get.status_code == 403

        r = await as_user(
            "student",
            "POST",
            "/modules/ops/safeguarding/report",
            json={"category": "bullying", "summary": "Someone was unkind to me at school."},
        )
        assert r.status_code == 201

        r = await as_user(
            "tutor",
            "POST",
            "/modules/ops/safeguarding/report",
            json={"category": "online_safety", "summary": "Independent tutor session concern."},
        )
        assert r.status_code == 201
        tutor_case = r.json()
        plat_list = await as_user("plat", "GET", "/modules/ops/safeguarding")
        assert plat_list.status_code == 200
        assert any(c["ref_code"] == tutor_case["ref_code"] for c in plat_list.json())
        dsl_should_not = await as_user("dsl", "GET", "/modules/ops/safeguarding")
        assert all(c["ref_code"] != tutor_case["ref_code"] for c in dsl_should_not.json())

        r = await as_user(
            "parent",
            "POST",
            "/modules/ops/safeguarding/report",
            json={
                "category": "child_safety",
                "summary": "I do not feel safe reporting this to the school.",
                "report_to_madrasti": True,
                "student_id": ids["pupil"],
            },
        )
        assert r.status_code == 201
        direct = r.json()
        plat_list = await as_user("plat", "GET", "/modules/ops/safeguarding")
        assert any(c["ref_code"] == direct["ref_code"] for c in plat_list.json())

        r = await as_user(
            "parent",
            "POST",
            "/modules/ops/safeguarding/report",
            json={
                "category": "child_safety",
                "summary": "Child may be in danger now.",
                "immediate_danger": True,
                "student_id": ids["pupil"],
            },
        )
        assert r.status_code == 201
        crit_id = r.json()["id"]
        detail = await as_user("dsl", "GET", f"/modules/ops/safeguarding/{crit_id}")
        assert detail.status_code == 200
        assert detail.json()["severity"] == "Critical"
        bad = await as_user("dsl", "PATCH", f"/modules/ops/safeguarding/{crit_id}", json={"severity": "Low"})
        assert bad.status_code == 400

        other_teacher_list = await as_user("teacher", "GET", "/modules/ops/safeguarding")
        assert other_teacher_list.status_code == 403

        close = await as_user("dsl", "PATCH", f"/modules/ops/safeguarding/{school_case['id']}", json={"status": "Closed"})
        assert close.status_code == 400
        close = await as_user(
            "dsl",
            "PATCH",
            f"/modules/ops/safeguarding/{school_case['id']}",
            json={"status": "Closed", "closure_reason": "No further action after review."},
        )
        assert close.status_code == 200
        reopen = await as_user(
            "dsl",
            "PATCH",
            f"/modules/ops/safeguarding/{school_case['id']}",
            json={"status": "Under Review", "reopen_reason": "New information."},
        )
        assert reopen.status_code == 200

        note = await as_user(
            "dsl",
            "POST",
            f"/modules/ops/safeguarding/{school_case['id']}/notes",
            json={"body": "Confidential follow-up recorded."},
        )
        assert note.status_code == 201
        reporter_view = await as_user("teacher", "GET", f"/modules/ops/safeguarding/{school_case['id']}")
        assert reporter_view.status_code == 200
        assert "notes" not in reporter_view.json()

        refs = []
        for i in range(5):
            r = await as_user(
                "teacher",
                "POST",
                "/modules/ops/safeguarding/report",
                json={"category": "other", "summary": f"Concurrent {i} unique case body."},
            )
            assert r.status_code == 201
            refs.append(r.json()["ref_code"])
        assert len(set(refs)) == 5

        pub = await client.post(
            "/modules/ops/safeguarding/public-report",
            json={"category": "other", "summary": "Public anonymous-style report from the website.", "website": ""},
        )
        assert pub.status_code == 201
        plat_list = await as_user("plat", "GET", "/modules/ops/safeguarding")
        assert any(c["ref_code"] == pub.json()["ref_code"] for c in plat_list.json())

        admin_list = await as_user("admin", "GET", "/modules/ops/safeguarding")
        assert admin_list.status_code == 403

        esc = await as_user(
            "dsl",
            "POST",
            f"/modules/ops/safeguarding/{school_case['id']}/escalate",
            json={"reason": "Needs platform review."},
        )
        assert esc.status_code == 200
        plat_list = await as_user("plat", "GET", "/modules/ops/safeguarding")
        assert any(c["id"] == school_case["id"] for c in plat_list.json())

        async with AsyncSessionLocal() as db:
            n = (await db.execute(select(SafeguardingCase))).scalars().all()
            assert all(c.ref_code for c in n)

    await engine.dispose()
    print("PASS: safeguarding routing, officer ACL, emergency lock, unique refs, public report, escalate")


if __name__ == "__main__":
    asyncio.run(run())
