"""Phase 4: free Quran gate, Arabic samples, progression, child login controls."""
from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///:memory:",
    ENVIRONMENT="test",
    HUB_PUBLIC_URL="https://madrasti.online",
    SELF_STUDY_MODULE_ENABLED="true",
)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


async def run() -> None:
    import httpx
    from fastapi import APIRouter, FastAPI

    from app.api.v1.auth import router as auth_router
    from app.core.security import create_token, hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session
    from app.db.session import engine
    from app.models import FamilyChild, GlobalRole, User
    from app.models.self_study import SelfStudyLearner, SelfStudyParentLink
    from app.models.study import StudyLesson
    from app.modules.academic import register as academic
    from app.modules.self_study import register as self_study
    from app.services.self_study_progression import decide, seed_free_sample_lessons
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        parent = User(email="p4-parent@example.com", full_name="Parent", password_hash=hash_password("password123"), account_kind="parent")
        learner_user = User(email="p4-learn@example.com", full_name="Learner", password_hash=hash_password("password123"), account_kind="adult_learner")
        db.add_all([parent, learner_user])
        await db.flush()
        child = FamilyChild(parent_user_id=parent.id, full_name="Amina")
        db.add(child)
        await db.flush()
        child_login = User(
            email="amina@pupils.madrasti.online",
            username="amina.p4",
            full_name="Amina",
            password_hash=hash_password("password123"),
            account_kind="child",
        )
        db.add(child_login)
        await db.flush()
        child.user_id = child_login.id
        learner = SelfStudyLearner(user_id=learner_user.id, display_name="Learner", learner_kind="adult")
        db.add(learner)
        await db.flush()
        kid_learner = SelfStudyLearner(user_id=child_login.id, display_name="Amina", learner_kind="child", family_child_id=child.id)
        db.add(kid_learner)
        await db.flush()
        db.add(SelfStudyParentLink(parent_user_id=parent.id, learner_id=kid_learner.id))
        db.add(
            StudyLesson(
                slug="mad-ar-sample",
                title="Sample letters",
                age_band="7-9",
                category="letters",
                status="published",
                external_id="MAD-AR-SAMPLE",
                linguistic_approved=True,
                educational_approved=True,
            )
        )
        ids = {
            "parent": parent.id,
            "learner": learner_user.id,
            "child_login": child_login.id,
            "family_child": child.id,
            "kid_learner": kid_learner.id,
        }

    async with Session() as db:
        await seed_free_sample_lessons(db)
        lesson = (await db.execute(__import__("sqlalchemy").select(StudyLesson))).scalars().first()
        assert lesson is not None and lesson.is_free_sample is True
        ids["lesson"] = lesson.id

    assert decide(80)["action"] == "promote"
    assert decide(50)["action"] == "hold"
    assert decide(49)["action"] == "review"
    assert decide(80)["policy"]["provisional"] is True

    app = FastAPI()
    app.include_router(auth_router, prefix="/api/v1")
    academic_routes = APIRouter()
    academic(academic_routes)
    app.include_router(academic_routes, prefix="/modules/academic")
    ss_routes = APIRouter()
    self_study(ss_routes)
    app.include_router(ss_routes, prefix="/modules/self_study")

    def hdr(uid: int) -> dict:
        return {"Authorization": "Bearer " + create_token(subject=str(uid), token_type="access")}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        policy = await http.get("/modules/self_study/progression-policy")
        assert policy.status_code == 200, policy.text
        assert policy.json()["promote_min_pct"] == 80

        onboard = await http.post(
            "/api/v1/auth/onboarding",
            headers=hdr(ids["parent"]),
            json={"account_kind": "parent", "starting_journey": "self_study"},
        )
        assert onboard.status_code == 200, onboard.text
        me = await http.get("/api/v1/auth/me", headers=hdr(ids["parent"]))
        assert me.json()["account_kind"] == "parent"
        assert "self_study" in me.json()["active_journeys"]

        reset = await http.post(
            "/modules/academic/parent/child-login/reset-password",
            headers=hdr(ids["parent"]),
            json={"family_child_id": ids["family_child"], "password": "newpass123"},
        )
        assert reset.status_code == 200, reset.text
        disabled = await http.post(
            "/modules/academic/parent/child-login/disable",
            headers=hdr(ids["parent"]),
            json={"family_child_id": ids["family_child"]},
        )
        assert disabled.status_code == 200, disabled.text
        login = await http.post("/api/v1/auth/login", json={"email": "amina.p4", "password": "newpass123"})
        assert login.status_code == 403, login.text

        level = await http.post(
            f"/modules/self_study/parent/children/{ids['kid_learner']}/level",
            headers=hdr(ids["parent"]),
            json={"level": "letters"},
        )
        assert level.status_code == 200, level.text
        assert level.json()["level_override"] == "letters"

    print("phase4 ok")


if __name__ == "__main__":
    asyncio.run(run())
