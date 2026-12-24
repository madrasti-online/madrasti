"""Phase 8: role switch, parent absence, report notify publish, homework scope, staff class assign."""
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

ROOT = Path(__file__).resolve().parents[3]


def check_hub_static() -> None:
    dash = (ROOT / "apps/hub/src/routes/dashboard.tsx").read_text(encoding="utf-8")
    assert "switchDashboardRole" in dash
    assert "Switch role" in dash
    assert "leave_decision" in dash
    assert "report_card" in dash
    assert "progressNotes" in dash

    session = (ROOT / "apps/hub/src/lib/dashboard-session.ts").read_text(encoding="utf-8")
    assert "switchDashboardRole" in session

    menus = (ROOT / "apps/hub/src/data/dashboards.ts").read_text(encoding="utf-8")
    assert "progressNotes" in menus

    page = (ROOT / "apps/hub/src/routes/dashboard.$page.tsx").read_text(encoding="utf-8")
    assert "TeacherProgressNotes" in page

    parent_live = (ROOT / "apps/hub/src/components/dash/ParentLive.tsx").read_text(encoding="utf-8")
    assert "student_id" in parent_live
    assert "absence-note" in parent_live

    join = (ROOT / "apps/hub/src/components/dash/SchoolJoinQr.tsx").read_text(encoding="utf-8")
    assert "link-password" in join

    staff = (ROOT / "apps/hub/src/components/dash/SchoolStaff.tsx").read_text(encoding="utf-8")
    assert "class_group_id" in staff
    assert "Assign to class" in staff

    mobile_extras = (ROOT / "apps/mobile/src/components/ParentSchoolExtras.tsx").read_text(encoding="utf-8")
    assert "parent/activities" in mobile_extras
    assert "parent/report-cards" in mobile_extras

    role_tabs = (ROOT / "apps/mobile/src/screens/wired/RoleTabs.tsx").read_text(encoding="utf-8")
    assert "ParentSchoolExtras" in role_tabs
    assert "school_extras" in role_tabs

    connect = (ROOT / "apps/mobile/app/(auth)/connect-school.tsx").read_text(encoding="utf-8")
    assert "lookupParentInvite" in connect
    assert "acceptParentInvite" in connect
    assert "School join code" not in connect

    index = (ROOT / "apps/mobile/app/(app)/index.tsx").read_text(encoding="utf-8")
    assert "school_extras" in index

    sg = (ROOT / "apps/api/app/services/safeguarding.py").read_text(encoding="utf-8")
    assert '"deputy"' in sg


async def check_apis() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI
    from sqlalchemy import select

    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        AcademicSemester,
        AcademicYear,
        AppNotification,
        ClassGroup,
        Enrollment,
        Membership,
        MembershipRole as R,
        Organisation,
        SafeguardingOfficer,
        StudentProfile,
        User,
    )
    from app.models.learning import HomeworkAssignment
    from app.modules.learning import register as learning
    from app.modules.ops import register as ops
    from app.modules.school_tools.classes import register_classes
    from app.modules.school_tools.models import GradeAssessment
    from app.services import safeguarding as sg

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="P8 School", slug="p8-school", management_demo=True)
        db.add(school)
        await db.flush()
        admin = User(email="admin8@example.com", full_name="Admin Eight", password_hash=hash_password("password123"))
        teacher = User(email="teacher8@example.com", full_name="Teacher Eight", password_hash=hash_password("password123"))
        other_teacher = User(email="other8@example.com", full_name="Other Eight", password_hash=hash_password("password123"))
        parent = User(email="parent8@example.com", full_name="Parent Eight", password_hash=hash_password("password123"))
        student_user = User(email="student8@example.com", full_name="Student Eight", password_hash=hash_password("password123"))
        db.add_all([admin, teacher, other_teacher, parent, student_user])
        await db.flush()
        db.add_all(
            [
                Membership(user_id=admin.id, organisation_id=school.id, role=R.school_admin),
                Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher),
                Membership(user_id=other_teacher.id, organisation_id=school.id, role=R.teacher),
                Membership(user_id=parent.id, organisation_id=school.id, role=R.parent),
            ]
        )
        cls_a = ClassGroup(organisation_id=school.id, name="Year A", teacher_user_id=teacher.id, status="Active")
        cls_b = ClassGroup(organisation_id=school.id, name="Year B", teacher_user_id=other_teacher.id, status="Active")
        db.add_all([cls_a, cls_b])
        await db.flush()
        child = StudentProfile(
            organisation_id=school.id,
            full_name="Child Eight",
            user_id=student_user.id,
            guardian_email=parent.email,
            status="Active",
        )
        other_child = StudentProfile(
            organisation_id=school.id,
            full_name="Other Child",
            status="Active",
        )
        db.add_all([child, other_child])
        await db.flush()
        db.add_all(
            [
                Enrollment(class_group_id=cls_a.id, student_id=child.id, status="Active"),
                Enrollment(class_group_id=cls_b.id, student_id=other_child.id, status="Active"),
            ]
        )
        year = AcademicYear(organisation_id=school.id, code="2026", label="2026/27", is_current=True)
        db.add(year)
        await db.flush()
        sem = AcademicSemester(academic_year_id=year.id, name="Autumn", sort_order=1)
        db.add(sem)
        await db.flush()
        assess = GradeAssessment(
            organisation_id=school.id,
            class_group_id=cls_a.id,
            semester_id=sem.id,
            title="Quiz 1",
            subject="Maths",
            published=False,
        )
        db.add(assess)
        hw_a = HomeworkAssignment(
            organisation_id=school.id,
            class_group_id=cls_a.id,
            title="HW A",
            created_by_user_id=teacher.id,
        )
        hw_b = HomeworkAssignment(
            organisation_id=school.id,
            class_group_id=cls_b.id,
            title="HW B",
            created_by_user_id=other_teacher.id,
        )
        db.add_all([hw_a, hw_b])
        await db.flush()
        ids = {
            "school": school.id,
            "admin": admin.id,
            "teacher": teacher.id,
            "other": other_teacher.id,
            "parent": parent.id,
            "student": student_user.id,
            "child": child.id,
            "cls_a": cls_a.id,
            "cls_b": cls_b.id,
            "sem": sem.id,
            "assess": assess.id,
        }

    async with Session.begin() as db:
        officer_user = User(
            email="deputy8@example.com",
            full_name="Deputy Eight",
            password_hash=hash_password("password123"),
        )
        db.add(officer_user)
        await db.flush()
        db.add(
            SafeguardingOfficer(
                organisation_id=ids["school"],
                user_id=officer_user.id,
                role="deputy",
                full_name="Deputy Eight",
                email="deputy8@example.com",
                confirmed=True,
                is_active=True,
                scope="school",
            )
        )
    async with Session() as db:
        assert await sg.school_has_dsl(db, ids["school"]) is True

    app = FastAPI()
    learn_r = APIRouter()
    learning(learn_r)
    app.include_router(learn_r, prefix="/modules/learning")
    st_r = APIRouter()
    register_classes(st_r)
    app.include_router(st_r, prefix="/modules/school_tools")
    ops_r = APIRouter()
    ops(ops_r)
    app.include_router(ops_r, prefix="/modules/ops")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        r = await http.post(
            "/modules/learning/absence-note",
            headers=hdr(ids["parent"]),
            json={
                "student_id": ids["child"],
                "class_group_id": ids["cls_a"],
                "session_title": "Maths",
                "reason": "Dental appointment",
            },
        )
        assert r.status_code == 201, r.text

        r = await http.get("/modules/learning/homework", headers=hdr(ids["teacher"]))
        assert r.status_code == 200, r.text
        titles = {row["title"] for row in r.json()}
        assert "HW A" in titles
        assert "HW B" not in titles

        r = await http.post(
            "/modules/learning/progress",
            headers=hdr(ids["teacher"]),
            json={
                "student_id": ids["child"],
                "class_group_id": ids["cls_a"],
                "title": "Great reading",
                "summary": "Strong fluency",
                "published": True,
            },
        )
        assert r.status_code == 201, r.text
        async with Session() as db:
            notes = (
                await db.execute(
                    select(AppNotification).where(AppNotification.user_id.in_([ids["parent"], ids["student"]]))
                )
            ).scalars().all()
            kinds = {(n.user_id, n.kind) for n in notes}
            assert (ids["parent"], "progress") in kinds
            assert (ids["student"], "progress") in kinds

        r = await http.post(
            f"/modules/school_tools/report-card/notify?class_id={ids['cls_a']}&semester_id={ids['sem']}",
            headers=hdr(ids["admin"]),
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("published", 0) >= 1
        assert "notified" in body
        async with Session() as db:
            a = await db.get(GradeAssessment, ids["assess"])
            assert a is not None and a.published is True

        r = await http.post(
            "/modules/ops/school/staff",
            headers=hdr(ids["admin"]),
            json={
                "email": "newteacher8@example.com",
                "first_name": "New",
                "last_name": "Teacher",
                "role": "teacher",
                "password": "Password123!",
                "send_join_qr": False,
                "class_group_id": ids["cls_b"],
            },
        )
        assert r.status_code == 201, r.text
        staff_body = r.json()
        assert staff_body.get("class_group_id") == ids["cls_b"]
        async with Session() as db:
            cg = await db.get(ClassGroup, ids["cls_b"])
            assert cg is not None and cg.teacher_user_id == staff_body["user_id"]


async def main() -> None:
    check_hub_static()
    await check_apis()
    print("PASS: phase 8 cross-role polish")


if __name__ == "__main__":
    asyncio.run(main())
