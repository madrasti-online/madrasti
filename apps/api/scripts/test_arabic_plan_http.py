"""Temporary: Arabic plan wizard API over HTTP (SQLite)."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
DB = ROOT / "_tmp_arabic_plan.db"
if DB.exists():
    DB.unlink()
A_EMAIL = f"a-{uuid.uuid4().hex[:6]}@t.test"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB.as_posix()}"
os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ["STUDY_MODULE_ENABLED"] = "true"
os.environ["SELF_STUDY_MENU_BOTH_EMAILS"] = A_EMAIL
os.environ.setdefault("CORS_ORIGINS", '["http://localhost"]')
logging.disable(logging.WARNING)

from app.core.config import get_settings

get_settings.cache_clear()

from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.core.security import create_token, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import AsyncSessionLocal, engine  # noqa: E402
import app.models  # noqa: F401,E402
from app.models import User  # noqa: E402
from app.models.self_study import SelfStudyLearner  # noqa: E402
from app.models.self_study_curriculum import SelfStudySession, SelfStudySkillMapEntry  # noqa: E402
from app.models.study import StudyLesson  # noqa: E402
from app.main import app  # noqa: E402

engine.echo = False
P = "/api/v1/modules/self_study"


def ok(name, cond, detail=""):
    print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f" - {detail}" if detail else ""))
    if not cond:
        raise SystemExit(1)


PLACEMENT = {
    "recommended_starting_level": "A1",
    "demonstrated_skills": [{"skill": "letters"}],
    "areas_requiring_improvement": [{"skill": "vocabulary"}],
}


async def main():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        ua = User(email=A_EMAIL, full_name="A", password_hash=hash_password("x" * 8))
        ub = User(email=f"b-{uuid.uuid4().hex[:6]}@t.test", full_name="B", password_hash=hash_password("x" * 8))
        db.add_all([ua, ub])
        await db.flush()
        la = SelfStudyLearner(user_id=ua.id, display_name="A", learner_kind="adult", age_band="adult", preferred_language="ar",
                              status="active", profile_json=json.dumps({"questionnaire": {"learner_kind": "adult"}, "placement_result": PLACEMENT}))
        lb = SelfStudyLearner(user_id=ub.id, display_name="B", learner_kind="adult", age_band="adult", preferred_language="ar",
                              status="active", profile_json=json.dumps({"questionnaire": {}, "placement_result": PLACEMENT}))
        db.add_all([la, lb])
        await db.commit()
        ida, idb, lida, lidb = ua.id, ub.id, la.id, lb.id
    ta = {"Authorization": "Bearer " + create_token(subject=str(ida), token_type="access")}
    tb = {"Authorization": "Bearer " + create_token(subject=str(idb), token_type="access")}
    plan = {"goals": ["vocabulary", "reading"], "study_days": ["mon", "wed", "fri"], "session_minutes": 20}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get(f"{P}/learners/{lida}/arabic-plan", headers=ta)
        j = r.json()
        ok("overview: no plan yet", r.status_code == 200 and j["state"] == "none" and j["plan"] is None, r.text[:200])
        ok("placement summary found", j["placement"]["has_result"] and j["placement"]["starting_level"] == "A1")
        ok("recommended goal from weakness (vocabulary)", "vocabulary" in j["placement"]["recommended_goals"], str(j["placement"]["recommended_goals"]))
        ok("entitled (test account)", j["entitled"] is True)

        r = await c.get(f"{P}/learners/{lida}/arabic-plan", headers=tb)
        ok("other user cannot read overview -> 403", r.status_code == 403, str(r.status_code))
        r = await c.post(f"{P}/learners/{lidb}/arabic-plan/preview", json=plan, headers=tb)
        ok("no subscription -> preview 403", r.status_code == 403, r.text[:120])
        r = await c.put(f"{P}/learners/{lidb}/arabic-plan", json=plan, headers=tb)
        ok("no subscription -> save 403", r.status_code == 403)

        r = await c.post(f"{P}/learners/{lida}/arabic-plan/preview", json={**plan, "study_days": []}, headers=ta)
        ok("no study days -> 400", r.status_code == 400, str(r.status_code))

        # --- No approved content yet ---
        r = await c.post(f"{P}/learners/{lida}/arabic-plan/preview", json=plan, headers=ta)
        pv = r.json()["preview"]
        ok("preview without content: clear limitation, nothing invented", pv["item_count"] == 0 and pv["sufficient_content"] is False and bool(pv["limitation"]), str(pv["limitation"]))
        r = await c.put(f"{P}/learners/{lida}/arabic-plan", json=plan, headers=ta)
        j = r.json()
        ok("save without content -> waiting_content, no sessions", r.status_code == 200 and j["state"] == "waiting_content" and j["upcoming"] == [], f"state={j.get('state')} upcoming={len(j.get('upcoming', []))} curr={j.get('curriculum')}")
        ok("settings stored", j["plan"]["goals"] == ["vocabulary", "reading"] and j["plan"]["study_days"] == ["mon", "wed", "fri"])

        # --- Seed approved content ---
        async with AsyncSessionLocal() as db:
            skills = ["letters", "vowels", "word_decoding", "reading", "vocabulary", "writing", "grammar"]
            for i, sk in enumerate(skills):
                for k in range(3):
                    lesson = StudyLesson(slug=f"l-{sk}-{k}", title=f"درس {sk} {k}", age_band="13-16", category="x", status="published",
                                         external_id=f"MAD-AR-{i}{k:02d}")
                    db.add(lesson)
                    await db.flush()
                    db.add(SelfStudySkillMapEntry(skill_id=sk, lesson_id=lesson.id, approval_status="approved", independent_study_suitable=True,
                                                  sequence_hint=k, estimated_minutes=10, age_bands_json=json.dumps(["13-16"])))
            await db.commit()

        start = date.today() + timedelta(days=5)
        body = {**plan, "start_on": start.isoformat()}
        r = await c.post(f"{P}/learners/{lida}/arabic-plan/preview", json=body, headers=ta)
        pv = r.json()["preview"]
        ok("preview with content: path + lessons", pv["item_count"] > 0 and pv["sufficient_content"] and len(pv["path"]) > 0, f"items={pv['item_count']} skills={[p['skill'] for p in pv['path']]}")
        ok("preview starts on chosen date", pv["start_on"] == start.isoformat() and all(w["date"] >= start.isoformat() for w in pv["first_four_weeks"]))
        ok("preview only uses chosen weekdays", all(date.fromisoformat(w["date"]).weekday() in (0, 2, 4) for w in pv["first_four_weeks"] if w.get("session_kind") == "lesson"))
        ok("weekly minutes = 3 x 20", pv["weekly_minutes"] == 60)
        ok("only real lessons offered (titles from DB)", all((i["title"] or "").startswith("درس ") for i in pv["items"]))
        ok("preview wrote nothing", len((await c.get(f"{P}/learners/{lida}/sessions", headers=ta)).json()["sessions"]) == 0)

        r = await c.put(f"{P}/learners/{lida}/arabic-plan", json=body, headers=ta)
        j = r.json()
        ok("confirm -> active plan with sessions", r.status_code == 200 and j["state"] == "active" and j["sessions_created"] > 0, r.text[:200])
        async with AsyncSessionLocal() as db:
            rows = (await db.execute(select(SelfStudySession).where(SelfStudySession.learner_id == lida))).scalars().all()
            ok("no session before the start date", all(s.scheduled_on >= start for s in rows), str(min(s.scheduled_on for s in rows)))
            ok("sessions only on chosen weekdays", all(s.scheduled_on.weekday() in (0, 2, 4) for s in rows))
            first = sorted(rows, key=lambda s: s.scheduled_on)[0]
            first.status = "completed"
            done_lessons = json.loads(first.objectives_json or "{}").get("lesson_ids") or []
            await db.commit()
            first_id = first.id
        ok("skills progress is real (0 completed before)", all(p["completed"] == 0 for p in j["skills_progress"]))

        # --- Edit plan: history kept, only future rebuilt ---
        edit = {**body, "study_days": ["tue", "thu"], "session_minutes": 30}
        r = await c.put(f"{P}/learners/{lida}/arabic-plan", json=edit, headers=ta)
        j = r.json()
        ok("edit keeps plan active", r.status_code == 200 and j["state"] == "active" and j["plan"]["study_days"] == ["tue", "thu"])
        async with AsyncSessionLocal() as db:
            rows = (await db.execute(select(SelfStudySession).where(SelfStudySession.learner_id == lida))).scalars().all()
            kept = [s for s in rows if s.id == first_id]
            ok("completed session preserved after edit", len(kept) == 1 and kept[0].status == "completed")
            upcoming = [s for s in rows if s.status == "upcoming"]
            ok("rebuilt future sessions follow new days", upcoming and all(s.scheduled_on.weekday() in (1, 3) for s in upcoming))
            new_ids = {lid for s in upcoming for lid in (json.loads(s.objectives_json or "{}").get("lesson_ids") or [])}
            ok("finished lessons are not planned again", not (set(done_lessons) & new_ids), f"{set(done_lessons) & new_ids}")
        ok("skills progress counts the finished lesson", sum(p["completed"] for p in j["skills_progress"]) == len(done_lessons), str(j["skills_progress"]))
        ok("completed sessions counted", j["completed_sessions"] == 1)

        # --- Pause / resume ---
        r = await c.post(f"{P}/learners/{lida}/arabic-plan/pause", headers=ta)
        j = r.json()
        ok("pause -> paused, future sessions removed, history kept", j["state"] == "paused" and j["upcoming"] == [] and j["completed_sessions"] == 1, r.text[:160])
        r = await c.post(f"{P}/learners/{lida}/arabic-plan/resume", headers=ta)
        j = r.json()
        ok("resume -> active with sessions again", j["state"] == "active" and len(j["upcoming"]) > 0, r.text[:160])
        r = await c.post(f"{P}/learners/{lida}/arabic-plan/pause", headers=tb)
        ok("other user cannot pause -> 403", r.status_code == 403)

        # --- Lesson player reports finished lessons; session completes when all are done ---
        async with AsyncSessionLocal() as db:
            nxt = (await db.execute(select(SelfStudySession).where(
                SelfStudySession.learner_id == lida, SelfStudySession.status == "upcoming",
                SelfStudySession.session_kind == "lesson").order_by(SelfStudySession.scheduled_on))).scalars().first()
            sid = nxt.id
            ids = [i for i in (json.loads(nxt.objectives_json or "{}").get("lesson_ids") or []) if i]
        ok("future session has lessons", len(ids) >= 1, str(ids))
        r = await c.get(f"/api/v1/modules/study/lessons/{ids[0]}", headers=ta)
        ok("learner can open a lesson from their plan", r.status_code == 200, f"{r.status_code} {r.text[:120]}")
        r = await c.get(f"/api/v1/modules/study/lessons/{ids[0]}", headers=tb)
        ok("another user cannot open it", r.status_code in (403, 404), str(r.status_code))
        r = await c.post(f"{P}/sessions/{sid}/lesson-done", json={"lesson_id": 999999}, headers=ta)
        ok("lesson not in session -> 400", r.status_code == 400)
        r = await c.post(f"{P}/sessions/{sid}/lesson-done", json={"lesson_id": ids[0]}, headers=tb)
        ok("other user cannot report -> 403", r.status_code == 403)
        for k, lid in enumerate(ids):
            r = await c.post(f"{P}/sessions/{sid}/lesson-done", json={"lesson_id": lid}, headers=ta)
            j = r.json()
            last = k == len(ids) - 1
            ok(f"lesson {k + 1}/{len(ids)} done (early start allowed)", r.status_code == 200 and j["session_complete"] == last
               and (j["next_lesson_id"] == (None if last else ids[k + 1])), r.text[:160])
        r = await c.get(f"{P}/learners/{lida}/arabic-plan", headers=ta)
        ok("completed session counted in progress", r.json()["completed_sessions"] == 2, str(r.json()["completed_sessions"]))

    # --- Link a finished assessment to an account that has no learner yet ---
    from datetime import datetime, timezone

    from app.models.self_study import PlacementSession

    async with AsyncSessionLocal() as db:
        uc = User(email=f"c-{uuid.uuid4().hex[:6]}@t.test", full_name="C", password_hash=hash_password("x" * 8))
        ud = User(email=f"d-{uuid.uuid4().hex[:6]}@t.test", full_name="D", password_hash=hash_password("x" * 8))
        db.add_all([uc, ud])
        await db.flush()
        db.add(PlacementSession(session_token=uuid.uuid4().hex, claim_token=uuid.uuid4().hex, status="completed", user_id=uc.id,
                                expires_at=datetime.now(timezone.utc) + timedelta(days=7), questionnaire_json=json.dumps({"learner_kind": "adult"}),
                                result_json=json.dumps(PLACEMENT)))
        await db.commit()
        idc, idd = uc.id, ud.id
    tc = {"Authorization": "Bearer " + create_token(subject=str(idc), token_type="access")}
    td = {"Authorization": "Bearer " + create_token(subject=str(idd), token_type="access")}
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get(f"{P}/learners/me", headers=tc)
        ok("before link: no learner", r.status_code == 200 and r.json().get("learner") is None, r.text[:120])
        r = await c.post(f"{P}/arabic-plan/link-assessment", headers=tc)
        ok("link creates learner", r.status_code == 200 and r.json().get("learner_id"), r.text[:160])
        lid = r.json()["learner_id"]
        r = await c.get(f"{P}/learners/{lid}/arabic-plan", headers=tc)
        j = r.json()
        ok("linked learner has the result -> wizard state", j["placement"]["has_result"] and j["state"] == "none", r.text[:160])
        r = await c.post(f"{P}/arabic-plan/link-assessment", headers=tc)
        ok("link again is safe (same learner)", r.status_code == 200 and r.json()["learner_id"] == lid)
        r = await c.post(f"{P}/arabic-plan/link-assessment", headers=td)
        ok("no finished assessment -> 404", r.status_code == 404, str(r.status_code))

    await engine.dispose()
    print("ALL PASS")


asyncio.run(main())
