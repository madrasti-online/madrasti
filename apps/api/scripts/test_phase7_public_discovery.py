"""Phase 7: locale slug loaders, enrol honesty, live mark-rest-absent, self-study menu trim."""
from __future__ import annotations

import asyncio
import os
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///:memory:",
    ENVIRONMENT="test",
    HUB_PUBLIC_URL="https://madrasti.online",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ROOT = Path(__file__).resolve().parents[3]


def check_hub_static() -> None:
    for name, loader in (
        ("schools", "loadSchoolSlug"),
        ("classes", "loadClassSlug"),
        ("tutors", "loadTutorSlug"),
    ):
        locale = (ROOT / f"apps/hub/src/routes/$locale.{name}.$slug.tsx").read_text(encoding="utf-8")
        assert "loader:" in locale, f"{name} locale missing loader"
        assert loader in locale, f"{name} locale missing {loader}"
        legacy = (ROOT / f"apps/hub/src/routes/{name}.$slug.tsx").read_text(encoding="utf-8")
        assert f"params.slug" in legacy, name
        assert f"export async function {loader}" in legacy, loader

    schools = (ROOT / "apps/hub/src/routes/schools.$slug.tsx").read_text(encoding="utf-8")
    assert "Interest sent! The school will contact you soon." not in schools
    assert "Browse live schools" in schools

    classes = (ROOT / "apps/hub/src/routes/classes.$slug.tsx").read_text(encoding="utf-8")
    assert "Enrolment is coming soon" not in classes
    assert "View tutor / book" in classes

    live = (ROOT / "apps/hub/src/components/dash/SchoolLive.tsx").read_text(encoding="utf-8")
    assert "mark_rest_absent" in live

    tutor_live = (ROOT / "apps/hub/src/components/dash/TutorLive.tsx").read_text(encoding="utf-8")
    assert "attendance-history" in tutor_live

    menus = (ROOT / "apps/hub/src/data/dashboards.ts").read_text(encoding="utf-8")
    assert "ssPlans" not in menus
    assert "ssFamilyDiscounts" not in menus
    assert "ssSkillsMap" in menus

    parent_ss = (ROOT / "apps/hub/src/components/dash/ParentSelfStudy.tsx").read_text(encoding="utf-8")
    assert "Weekly Arabic report" in parent_ss or "تقرير العربية الأسبوعي" in parent_ss

    auth = (ROOT / "apps/hub/src/routes/auth.tsx").read_text(encoding="utf-8")
    picker = (ROOT / "apps/hub/src/components/auth/RegisterRolePicker.tsx").read_text(encoding="utf-8")
    school = (ROOT / "apps/hub/src/routes/register.school.tsx").read_text(encoding="utf-8")
    tutor = (ROOT / "apps/hub/src/routes/register.tutor.tsx").read_text(encoding="utf-8")
    header = (ROOT / "apps/hub/src/components/site/SiteHeader.tsx").read_text(encoding="utf-8")
    chooser = (ROOT / "apps/hub/src/components/auth/RegisterChooserPage.tsx").read_text(encoding="utf-8")
    assert "RegisterRolePicker" not in auth
    assert "SocialLoginButtons" in auth
    assert "RegisterRolePicker" in chooser
    assert "SocialLoginButtons" not in chooser
    assert "SocialLoginButtons" in school
    assert "SocialLoginButtons" in tutor
    assert "RegisterRolePicker" not in school
    assert "RegisterRolePicker" not in tutor
    assert "grid-cols-3" not in picker
    assert 'path="/register"' in header
    assert '"/register/school"' in picker
    assert '"/register/tutor"' in picker
    assert "Student / Parent" in picker
    assert "schools/register" in school
    assert "invite-school.ps1" not in school
    assert "Have an invite?" not in school
    assert "Invite code or link" not in school
    assert "Student logins come from a school or parent invite" in auth


async def check_mark_rest_absent() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI

    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import (
        AttendanceMark,
        AttendanceSession,
        ClassGroup,
        Enrollment,
        LiveClassJoin,
        LiveClassSession,
        Membership,
        MembershipRole as R,
        Organisation,
        StudentProfile,
        User,
    )
    from app.modules.classroom import register as classroom
    from sqlalchemy import select

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="P7 School", slug="p7-school", management_demo=True)
        db.add(school)
        await db.flush()
        teacher = User(email="t7@example.com", full_name="Teacher Seven", password_hash=hash_password("password123"))
        student_user = User(email="s7@example.com", full_name="Student Seven", password_hash=hash_password("password123"))
        absent_user = User(email="a7@example.com", full_name="Absent Seven", password_hash=hash_password("password123"))
        db.add_all([teacher, student_user, absent_user])
        await db.flush()
        db.add(Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher))
        cls = ClassGroup(organisation_id=school.id, name="Year 1", teacher_user_id=teacher.id, status="Active")
        db.add(cls)
        await db.flush()
        present = StudentProfile(
            organisation_id=school.id,
            full_name="Present Pupil",
            user_id=student_user.id,
            status="Active",
        )
        missing = StudentProfile(
            organisation_id=school.id,
            full_name="Missing Pupil",
            user_id=absent_user.id,
            status="Active",
        )
        db.add_all([present, missing])
        await db.flush()
        db.add_all(
            [
                Enrollment(class_group_id=cls.id, student_id=present.id, status="Active"),
                Enrollment(class_group_id=cls.id, student_id=missing.id, status="Active"),
            ]
        )
        now = datetime.now(timezone.utc)
        session = LiveClassSession(
            organisation_id=school.id,
            class_group_id=cls.id,
            title="Live P7",
            room_name="p7-room",
            host_user_id=teacher.id,
            host_name=teacher.full_name,
            delivery_mode="online",
            status="live",
            scheduled_start=now,
            started_at=now,
        )
        db.add(session)
        await db.flush()
        db.add(
            LiveClassJoin(
                session_id=session.id,
                user_id=student_user.id,
                display_name="Present Pupil",
                role="student",
            )
        )
        ids = {
            "teacher": teacher.id,
            "session": session.id,
            "present": present.id,
            "missing": missing.id,
            "cls": cls.id,
        }

    app = FastAPI()
    routes = APIRouter()
    classroom(routes)
    app.include_router(routes, prefix="/modules/classroom")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        r = await http.post(
            f"/modules/classroom/sessions/{ids['session']}/end",
            headers=hdr(ids["teacher"]),
            json={"mark_rest_absent": True},
        )
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("marked_absent", 0) >= 1

        async with Session() as db:
            att = (
                await db.execute(
                    select(AttendanceSession).where(AttendanceSession.class_group_id == ids["cls"])
                )
            ).scalar_one()
            marks = (
                await db.execute(select(AttendanceMark).where(AttendanceMark.session_id == att.id))
            ).scalars().all()
            by_student = {m.student_id: m.status for m in marks}
            assert by_student.get(ids["missing"]) == "absent"
            # Present pupil joined — either unmarked here (join marked present earlier) or present
            if ids["present"] in by_student:
                assert by_student[ids["present"]] == "present"


async def main() -> None:
    check_hub_static()
    await check_mark_rest_absent()
    print("PASS: phase 7 public discovery + live roll")


if __name__ == "__main__":
    asyncio.run(main())
