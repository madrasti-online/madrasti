"""Phase 5: family submit + tutor review on tutor work; hub document upload APIs."""
from __future__ import annotations

import asyncio
import io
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
        AccountDocument,
        AppNotification,
        GlobalRole,
        Membership,
        MembershipRole as R,
        Organisation,
        TutorBooking,
        TutorOffering,
        TutorProfile,
        User,
    )
    from app.modules.ops import register as ops
    from app.modules.tutor_tools import TutorAssignment, register as tutor_tools

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        school = Organisation(name="P5 School", slug="p5-school", management_demo=True)
        db.add(school)
        await db.flush()
        tutor_user = User(
            email="tutor@example.com",
            full_name="Tutor",
            password_hash=hash_password("password123"),
        )
        parent = User(
            email="parent@example.com",
            full_name="Parent",
            password_hash=hash_password("password123"),
        )
        teacher = User(
            email="teacher@example.com",
            full_name="Teacher",
            password_hash=hash_password("password123"),
        )
        db.add_all([tutor_user, parent, teacher])
        await db.flush()
        tp = TutorProfile(
            user_id=tutor_user.id,
            display_name="Tutor Five",
            slug="tutor-phase5",
        )
        db.add(tp)
        db.add(Membership(user_id=teacher.id, organisation_id=school.id, role=R.teacher))
        await db.flush()
        offering = TutorOffering(
            tutor_profile_id=tp.id,
            title="Arabic 1:1",
            status="Live",
        )
        db.add(offering)
        await db.flush()
        booking = TutorBooking(
            offering_id=offering.id,
            parent_user_id=parent.id,
            student_name="Child Five",
            parent_email=parent.email,
            status="Confirmed",
        )
        db.add(booking)
        await db.flush()
        ids = {
            "tutor": tutor_user.id,
            "parent": parent.id,
            "teacher": teacher.id,
            "tp": tp.id,
            "booking": booking.id,
            "offering": offering.id,
        }

    app = FastAPI()
    tt_routes = APIRouter()
    ops_routes = APIRouter()
    tutor_tools(tt_routes)
    ops(ops_routes)
    app.include_router(tt_routes, prefix="/modules/tutor_tools")
    app.include_router(ops_routes, prefix="/modules/ops")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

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

        created = await req(
            "POST",
            "/modules/tutor_tools/tutor-assignments",
            uid=ids["tutor"],
            code=201,
            json={
                "booking_id": ids["booking"],
                "kind": "homework",
                "title": "Read page 3",
                "instructions": "Answer the questions",
            },
        )
        assert created["status"] == "assigned"
        assignment_id = created["id"]

        inbox = await req(
            "GET",
            "/modules/tutor_tools/tutor-assignments/inbox",
            uid=ids["parent"],
        )
        assert any(i["id"] == assignment_id for i in inbox)

        submitted = await req(
            "POST",
            f"/modules/tutor_tools/tutor-assignments/{assignment_id}/submit",
            uid=ids["parent"],
            json={"submission_text": "Child finished the page."},
        )
        assert submitted["status"] == "submitted"
        assert submitted["submission_text"] == "Child finished the page."

        async with Session() as db:
            notes = (
                await db.execute(
                    select(AppNotification).where(
                        AppNotification.user_id == ids["tutor"],
                        AppNotification.kind == "tutor_assignment_submitted",
                    )
                )
            ).scalars().all()
            assert len(notes) >= 1

        reviewed = await req(
            "POST",
            f"/modules/tutor_tools/tutor-assignments/{assignment_id}/review",
            uid=ids["tutor"],
            json={"status": "returned", "grade": "8/10", "feedback": "Good effort"},
        )
        assert reviewed["status"] == "returned"
        assert reviewed["grade"] == "8/10"
        assert reviewed["feedback"] == "Good effort"

        async with Session() as db:
            row = await db.get(TutorAssignment, assignment_id)
            assert row is not None
            assert row.status == "returned"
            assert row.grade == "8/10"
            parent_notes = (
                await db.execute(
                    select(AppNotification).where(
                        AppNotification.user_id == ids["parent"],
                        AppNotification.kind == "tutor_assignment_reviewed",
                    )
                )
            ).scalars().all()
            assert len(parent_notes) >= 1

        # Teacher account document upload (hub ParentExtras path)
        pdf = b"%PDF-1.4\n% tutor test\n"
        files = {"file": ("dbs.pdf", io.BytesIO(pdf), "application/pdf")}
        up = await http.post(
            "/modules/ops/account/documents/teacher/dbs",
            headers=hdr(ids["teacher"]),
            files=files,
        )
        assert up.status_code == 200, up.text
        meta = up.json()
        assert meta["kind"] == "dbs"
        assert meta["status"] == "uploaded"

        listed = await req(
            "GET",
            "/modules/ops/account/documents/teacher",
            uid=ids["teacher"],
        )
        assert any(d["kind"] == "dbs" and d["status"] == "uploaded" for d in listed)

        async with Session() as db:
            docs = (
                await db.execute(
                    select(AccountDocument).where(
                        AccountDocument.user_id == ids["teacher"],
                        AccountDocument.role == "teacher",
                        AccountDocument.kind == "dbs",
                    )
                )
            ).scalars().all()
            assert len(docs) == 1

        # Tutor media doc upload (hub TutorOps path)
        files2 = {"file": ("Passport.pdf", io.BytesIO(b"%PDF-1.4\nid\n"), "application/pdf")}
        tutor_up = await http.post(
            "/modules/ops/tutor/media?kind=doc&doc_kind=id&doc_name=Passport.pdf",
            headers=hdr(ids["tutor"]),
            files=files2,
        )
        assert tutor_up.status_code == 200, tutor_up.text
        assert tutor_up.json()["ok"] is True

        profile = await req("GET", "/modules/ops/tutor/profile", uid=ids["tutor"])
        assert any(d.get("kind") == "id" for d in (profile.get("cert_docs") or []))

        account = await req("GET", "/modules/ops/account", uid=ids["teacher"])
        assert "teacher" in account["membership_roles"]

    print("PASS: phase 5 tutor submit/review + document upload")


if __name__ == "__main__":
    asyncio.run(run())
