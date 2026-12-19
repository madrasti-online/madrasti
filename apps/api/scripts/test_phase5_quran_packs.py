"""Phase 5: programme track fields, recitation credits, and hour/review packs."""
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
    ALLOW_SIMULATE_PAYMENTS="true",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


async def run() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI

    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import GlobalRole, TutorProfile, User
    from app.models.platform_setting import PlatformSetting
    from app.models.quran import QuranAyahMastery, QuranProgramme
    from app.models.tutor_credits import StudentTutorBalance
    from app.modules.marketplace import register as marketplace
    from app.modules.ops import register as ops
    from app.modules.quran import register as quran
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        db.add(PlatformSetting(key="quran_qf_enabled", value="true"))
        db.add(PlatformSetting(key="quran_qf_integration_status", value="healthy"))
        student = User(
            email="p5-student@example.com",
            full_name="Student",
            password_hash=hash_password("password123"),
            account_kind="child",
        )
        tutor_user = User(
            email="p5-tutor@example.com",
            full_name="Muhaffiz",
            password_hash=hash_password("password123"),
            account_kind="tutor",
        )
        admin = User(
            email="p5-admin@example.com",
            full_name="Admin",
            password_hash=hash_password("password123"),
            global_role=GlobalRole.platform_admin,
        )
        db.add_all([student, tutor_user, admin])
        await db.flush()
        tp = TutorProfile(
            user_id=tutor_user.id,
            display_name="Muhaffiz One",
            slug="muhaffiz-one",
            is_listed=True,
            is_verified=True,
        )
        db.add(tp)
        await db.flush()
        ids = {"student": student.id, "tutor": tutor_user.id, "admin": admin.id, "tp": tp.id}

    app = FastAPI()
    api = APIRouter(prefix="/api/v1")
    quran_router = APIRouter()
    quran(quran_router)
    api.include_router(quran_router, prefix="/modules/quran")
    ops_router = APIRouter()
    ops(ops_router)
    api.include_router(ops_router, prefix="/modules/ops")
    market_router = APIRouter()
    marketplace(market_router)
    api.include_router(market_router, prefix="/modules/marketplace")
    app.include_router(api)

    def hdr(uid: int) -> dict[str, str]:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    audio = {"file": ("recitation.webm", io.BytesIO(b"webm-bytes"), "audio/webm")}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        old = await http.put(
            "/api/v1/modules/quran/me/programme",
            headers=hdr(ids["student"]),
            json={
                "level": "beginner",
                "goal_kind": "surah",
                "goal_chapter": 1,
                "days": [0, 1, 2],
                "session_minutes": 15,
            },
        )
        assert old.status_code == 200, old.text
        prog = old.json()["programme"]
        assert prog["goal_kind"] == "surah"
        assert prog["track"] == "self_study"
        assert prog["goal"] == "memorize"

        tracked = await http.put(
            "/api/v1/modules/quran/me/programme",
            headers=hdr(ids["student"]),
            json={
                "level": "beginner",
                "goal_kind": "surah",
                "goal_chapter": 1,
                "days": [0, 2, 4],
                "session_minutes": 20,
                "goal": "revision",
                "track": "async_muhaffiz",
                "start_surah": 1,
                "days_per_week": 3,
                "minutes_per_day": 20,
            },
        )
        assert tracked.status_code == 200, tracked.text
        saved = tracked.json()["programme"]
        assert saved["goal"] == "revision"
        assert saved["track"] == "async_muhaffiz"
        assert saved["goal_kind"] == "surah"
        assert saved["days_per_week"] == 3
        assert saved["minutes_per_day"] == 20

        blocked = await http.post(
            "/api/v1/modules/quran/recitations",
            headers=hdr(ids["student"]),
            data={"surah": "1", "ayah_from": "1", "ayah_to": "2", "muhaffiz_id": str(ids["tp"])},
            files=audio,
        )
        assert blocked.status_code == 409, blocked.text

        pack = await http.post(
            "/api/v1/modules/ops/tutor/credit-packs",
            headers=hdr(ids["tutor"]),
            json={"kind": "reviews", "title": "Five reviews", "quantity": 5, "price_gbp": "20.00"},
        )
        assert pack.status_code == 201, pack.text
        product_id = pack.json()["pack"]["marketplace_product_id"]
        checkout = await http.post(
            "/api/v1/modules/marketplace/checkout",
            json={
                "product_id": product_id,
                "quantity": 1,
                "buyer_email": "p5-student@example.com",
                "buyer_name": "Student",
                "provider": "simulate",
            },
        )
        assert checkout.status_code == 201, checkout.text
        order = checkout.json()
        paid = await http.post(
            "/api/v1/modules/marketplace/payments/confirm",
            json={"order_id": order["id"], "provider": "simulate", "payment_ref": order["payment_ref"]},
        )
        assert paid.status_code == 200, paid.text
        balances = await http.get("/api/v1/modules/ops/me/tutor-balances", headers=hdr(ids["student"]))
        assert balances.status_code == 200, balances.text
        assert balances.json()["balances"][0]["remaining_recitation_reviews"] == 5

        sent = await http.post(
            "/api/v1/modules/quran/recitations",
            headers=hdr(ids["student"]),
            data={"surah": "1", "ayah_from": "1", "ayah_to": "2", "muhaffiz_id": str(ids["tp"])},
            files={"file": ("recitation.webm", io.BytesIO(b"webm-bytes"), "audio/webm")},
        )
        assert sent.status_code == 201, sent.text
        rec_id = sent.json()["recitation"]["id"]

        inbox = await http.get("/api/v1/modules/quran/muhaffiz/inbox", headers=hdr(ids["tutor"]))
        assert inbox.status_code == 200, inbox.text
        assert any(r["id"] == rec_id for r in inbox.json()["recitations"])

        reviewed = await http.post(
            f"/api/v1/modules/quran/muhaffiz/recitations/{rec_id}/review",
            headers=hdr(ids["tutor"]),
            data={"status": "approved", "tajweed_notes": "Clear madd"},
        )
        assert reviewed.status_code == 200, reviewed.text
        assert reviewed.json()["recitation"]["credit_spent"] is True

        after = await http.get("/api/v1/modules/ops/me/tutor-balances", headers=hdr(ids["student"]))
        assert after.json()["balances"][0]["remaining_recitation_reviews"] == 4

        profit = await http.get("/api/v1/modules/ops/tutor/profit", headers=hdr(ids["tutor"]))
        assert profit.status_code == 200, profit.text
        assert float(profit.json()["estimated_total"]) >= 4.0

        self_prog = await http.put(
            "/api/v1/modules/quran/me/programme",
            headers=hdr(ids["student"]),
            json={
                "level": "beginner",
                "goal_kind": "surah",
                "goal_chapter": 1,
                "days": [0, 1],
                "track": "self_study",
                "goal": "memorize",
            },
        )
        assert self_prog.status_code == 200, self_prog.text
        free = await http.post(
            "/api/v1/modules/quran/recitations",
            headers=hdr(ids["student"]),
            data={"surah": "1", "ayah_from": "3", "ayah_to": "3", "muhaffiz_id": str(ids["tp"])},
            files={"file": ("recitation.webm", io.BytesIO(b"webm-bytes"), "audio/webm")},
        )
        assert free.status_code == 201, free.text
        free_id = free.json()["recitation"]["id"]
        free_review = await http.post(
            f"/api/v1/modules/quran/muhaffiz/recitations/{free_id}/review",
            headers=hdr(ids["tutor"]),
            data={"status": "approved", "tajweed_notes": "Good"},
        )
        assert free_review.status_code == 200, free_review.text
        assert free_review.json()["recitation"]["credit_spent"] is False
        still = await http.get("/api/v1/modules/ops/me/tutor-balances", headers=hdr(ids["student"]))
        assert still.json()["balances"][0]["remaining_recitation_reviews"] == 4

        oversight = await http.get("/api/v1/modules/quran/admin/recitations", headers=hdr(ids["admin"]))
        assert oversight.status_code == 200, oversight.text
        assert oversight.json()["approved"] >= 2

    async with Session() as db:
        mastery = (
            await db.execute(
                __import__("sqlalchemy").select(QuranAyahMastery).where(QuranAyahMastery.user_id == ids["student"])
            )
        ).scalars().all()
        assert any(m.verse_key == "1:1" and m.last_result == "mastered" for m in mastery)
        prog_row = (
            await db.execute(
                __import__("sqlalchemy").select(QuranProgramme).where(QuranProgramme.user_id == ids["student"])
            )
        ).scalars().first()
        assert prog_row is not None
        bal = (
            await db.execute(
                __import__("sqlalchemy").select(StudentTutorBalance).where(StudentTutorBalance.user_id == ids["student"])
            )
        ).scalar_one()
        assert bal.remaining_recitation_reviews == 4

    print("phase5 ok")


if __name__ == "__main__":
    asyncio.run(run())
