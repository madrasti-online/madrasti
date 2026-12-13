"""Phase 3: teacher can return a mark from interactive homework monitor."""
from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///:memory:",
    ENVIRONMENT="test",
    STUDY_MODULE_ENABLED="true",
    STUDY_SCHOOL_SURFACES_ENABLED="true",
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
        Membership,
        MembershipRole as R,
        Organisation,
        StudentProfile,
        User,
    )
    from app.models.learning import AppNotification, HomeworkAssignment, HomeworkSubmission
    from app.models.study import StudyAssignment
    from app.modules.study.school_surfaces import register_school_routes

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="P3 School", slug="p3-school", management_demo=True)
        db.add(school)
        await db.flush()
        teacher = User(
            email="teacher@example.com",
            full_name="Teacher",
            password_hash=hash_password("password123"),
        )
        student_user = User(
            email="pupil@example.com",
            full_name="Pupil",
            password_hash=hash_password("password123"),
        )
        parent = User(
            email="parent@example.com",
            full_name="Parent",
            password_hash=hash_password("password123"),
        )
        db.add_all([teacher, student_user, parent])
        await db.flush()
        db.add(Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher))
        db.add(Membership(user_id=student_user.id, organisation_id=school.id, role=R.student))
        group = ClassGroup(
            organisation_id=school.id,
            name="Class A",
            teacher_user_id=teacher.id,
            status="Active",
        )
        db.add(group)
        await db.flush()
        pupil = StudentProfile(
            organisation_id=school.id,
            full_name="Pupil One",
            user_id=student_user.id,
            guardian_email=parent.email,
            status="Active",
        )
        db.add(pupil)
        await db.flush()
        db.add(Enrollment(class_group_id=group.id, student_id=pupil.id, status="Active"))
        hw = HomeworkAssignment(
            organisation_id=school.id,
            class_group_id=group.id,
            title="Week 1 interactive",
            status="Published",
            created_by_user_id=teacher.id,
        )
        db.add(hw)
        await db.flush()
        asg = StudyAssignment(
            organisation_id=school.id,
            homework_assignment_id=hw.id,
            class_group_id=group.id,
            title="Week 1 interactive",
            items_json=json.dumps(
                [{"key": "t1", "title": "Task 1", "required": True, "kind": "lesson"}],
                ensure_ascii=False,
            ),
            status="assigned",
            created_by_user_id=teacher.id,
        )
        db.add(asg)
        await db.flush()
        ids = {
            "school": school.id,
            "teacher": teacher.id,
            "pupil": pupil.id,
            "student_user": student_user.id,
            "parent": parent.id,
            "asg": asg.id,
            "hw": hw.id,
        }

    app = FastAPI()
    routes = APIRouter()
    register_school_routes(routes)
    app.include_router(routes, prefix="/modules/study")

    async def fake_access(**kwargs):
        async with Session() as db:
            org = await db.get(Organisation, ids["school"])
            return org, None

    with (
        patch("app.modules.study.school_surfaces.study_module_on", return_value=True),
        patch("app.modules.study.school_surfaces.school_surfaces_on", return_value=True),
        patch(
            "app.modules.study.school_surfaces.require_school_study_access",
            new=AsyncMock(side_effect=fake_access),
        ),
    ):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as http:
            headers = {
                "Authorization": "Bearer "
                + create_token(subject=str(ids["teacher"]), token_type="access")
            }
            mon = await http.get(
                f"/modules/study/school/homework/{ids['asg']}/monitor",
                headers=headers,
            )
            assert mon.status_code == 200, mon.text
            body = mon.json()
            assert body["homework_assignment_id"] == ids["hw"]
            assert body["students"][0]["submission"] is None

            rev = await http.post(
                f"/modules/study/school/homework/{ids['asg']}/review-student",
                headers=headers,
                json={
                    "student_id": ids["pupil"],
                    "grade": "9/10",
                    "feedback": "Well done",
                    "status": "returned",
                },
            )
            assert rev.status_code == 200, rev.text
            data = rev.json()
            assert data["ok"] is True
            assert data["grade"] == "9/10"
            assert data["status"] == "returned"
            assert data["submission_id"]

            async with Session() as db:
                sub = await db.get(HomeworkSubmission, data["submission_id"])
                assert sub is not None
                assert sub.grade == "9/10"
                assert sub.status == "returned"
                assert sub.assignment_id == ids["hw"]
                notes = (
                    await db.execute(
                        select(AppNotification).where(
                            AppNotification.kind == "homework",
                            AppNotification.user_id.in_([ids["student_user"], ids["parent"]]),
                        )
                    )
                ).scalars().all()
                assert len(notes) >= 2

            mon2 = await http.get(
                f"/modules/study/school/homework/{ids['asg']}/monitor",
                headers=headers,
            )
            assert mon2.status_code == 200
            sub_out = mon2.json()["students"][0]["submission"]
            assert sub_out["grade"] == "9/10"
            assert sub_out["status"] == "returned"

    print("PASS: phase 3 review-student upserts mark and notifies family")


if __name__ == "__main__":
    asyncio.run(run())
