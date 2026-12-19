"""Phase 3: xlsx/CSV import preview, report PDF, mark-paid notes."""
from __future__ import annotations

import asyncio
import io
import os
import sys
from datetime import date, timedelta
from decimal import Decimal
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
    from openpyxl import Workbook
    from sqlalchemy import select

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
        SchoolSubscription,
        StudentProfile,
        SubscriptionPackage,
        User,
    )
    from app.models.fees import FeeInvoice
    from app.modules.learning import register as learning
    from app.modules.school_tools import register as school_tools
    from app.services.school_packages import ensure_school_packages
    import app.models  # noqa: F401
    import app.modules.school_tools.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session() as db:
        await ensure_school_packages(db)

    async with Session.begin() as db:
        packages = {p.code: p for p in (await db.execute(select(SubscriptionPackage))).scalars().all()}
        org = Organisation(name="Ops School", slug="ops-school")
        db.add(org)
        await db.flush()
        admin = User(
            email="ops-admin@example.com",
            password_hash=hash_password("pass12345"),
            full_name="Ops Admin",
            global_role=GlobalRole.user,
        )
        parent = User(
            email="ops-parent@example.com",
            password_hash=hash_password("pass12345"),
            full_name="Ops Parent",
            global_role=GlobalRole.user,
        )
        db.add_all([admin, parent])
        await db.flush()
        db.add(Membership(user_id=admin.id, organisation_id=org.id, role=R.school_admin))
        db.add(
            SchoolSubscription(
                organisation_id=org.id,
                package_id=packages["growth_200"].id,
                plan="growth",
                amount_gbp=Decimal("79"),
                status="Active",
                renews_on=(date.today() + timedelta(days=20)).isoformat(),
            )
        )
        klass = ClassGroup(organisation_id=org.id, name="Class 1A")
        db.add(klass)
        await db.flush()
        student = StudentProfile(
            organisation_id=org.id,
            full_name="Amina Khan",
            guardian_email=parent.email,
            parent_user_id=parent.id,
        )
        db.add(student)
        await db.flush()
        invoice = FeeInvoice(
            organisation_id=org.id,
            invoice_no="INV-OPS-1",
            family_name="Khan",
            payer_email=parent.email,
            student_name=student.full_name,
            student_id=student.id,
            description="Term fee",
            amount_gbp=Decimal("20.00"),
        )
        db.add(invoice)
        await db.flush()
        ids = {"admin": admin.id, "org": org.id, "student": student.id, "class": klass.id, "invoice": invoice.id}

    app = FastAPI()
    learning_routes = APIRouter()
    learning(learning_routes)
    app.include_router(learning_routes, prefix="/modules/learning")
    tools_routes = APIRouter()
    school_tools(tools_routes)
    app.include_router(tools_routes, prefix="/modules/school_tools")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    csv_bytes = (
        "first_name,last_name,class_name,guardian_email\n"
        "Yusuf,Khan,Class 1A,ops-parent@example.com\n"
    ).encode("utf-8")
    wb = Workbook()
    sheet = wb.active
    sheet.append(["first_name", "last_name", "class_name", "guardian_email"])
    sheet.append(["Layla", "Hassan", "Class 1A", "layla-parent@example.com"])
    xbuf = io.BytesIO()
    wb.save(xbuf)

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        preview = await http.post(
            "/modules/school_tools/students/import-preview",
            headers=hdr(ids["admin"]),
            files={"file": ("students.csv", csv_bytes, "text/csv")},
        )
        assert preview.status_code == 200, preview.text
        body = preview.json()
        assert body["count"] == 1
        assert body["rows"][0]["first_name"] == "Yusuf"
        assert "capacity" in body

        xpreview = await http.post(
            "/modules/school_tools/students/import-preview",
            headers=hdr(ids["admin"]),
            files={"file": ("students.xlsx", xbuf.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        )
        assert xpreview.status_code == 200, xpreview.text
        assert xpreview.json()["rows"][0]["first_name"] == "Layla"

        paid = await http.post(
            f"/modules/school_tools/fees/invoices/{ids['invoice']}/mark-paid",
            headers=hdr(ids["admin"]),
            json={"method": "cash", "notes": "Cash at office"},
        )
        assert paid.status_code == 200, paid.text
        async with Session() as db:
            row = await db.get(FeeInvoice, ids["invoice"])
            assert row is not None and row.status == "Paid"
            assert row.notes and "Cash at office" in row.notes
            assert row.receipt_no

        pdf = await http.get(
            f"/modules/school_tools/report-card/pdf?student_id={ids['student']}",
            headers=hdr(ids["admin"]),
        )
        assert pdf.status_code == 200, pdf.text
        assert pdf.headers["content-type"].startswith("application/pdf")
        assert pdf.content[:4] == b"%PDF"

        created = await http.post(
            "/modules/learning/homework",
            headers=hdr(ids["admin"]),
            json={"class_group_id": ids["class"], "title": "Read page 4", "status": "Published"},
        )
        assert created.status_code == 201, created.text

    print("phase3 ok")


if __name__ == "__main__":
    asyncio.run(run())
