"""Exercise mobile dashboard routes with signed requests and an isolated in-memory DB."""
import asyncio
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import subprocess
import sys


def test_mobile_dashboards():
    env = {**os.environ, "DATABASE_URL": "sqlite+aiosqlite:///:memory:", "ENVIRONMENT": "test"}
    subprocess.run([sys.executable, __file__, "--worker"], env=env, check=True)


async def run():
    from fastapi import FastAPI
    import httpx
    from sqlalchemy import select
    from app.core.security import create_token
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session, engine
    from app.models import (ClassGroup, DirectMessage, Enrollment, LiveClassSession, Membership,
                            MembershipRole, Organisation, ProgressEntry, SafeguardingCase, StudentProfile,
                            TutorBooking, TutorOffering, TutorProfile, User)
    from app.modules.learning.mobile_dashboards import router
    from app.modules.school_tools.models import TimetableSlot
    from app.modules.tutor_tools import TutorBookingMember

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    roles = ["student", "guardian", "teacher", "other"]
    now = datetime.now(timezone.utc).replace(microsecond=0)
    async with Session.begin() as db:
        u = {r: User(email=f"{r}@example.test", full_name=r.title(), password_hash="unused") for r in roles}
        org = Organisation(slug="isolated-calendar-test", name="School", management_demo=True)
        db.add_all([org, *u.values()])
        await db.flush()
        groups = [ClassGroup(organisation_id=org.id, name=n, teacher_user_id=who.id)
                  for n, who in (("Assigned", u["teacher"]), ("Not assigned", u["other"]))]
        pupil = StudentProfile(organisation_id=org.id, full_name="Pupil", user_id=u["student"].id,
                               guardian_email=u["guardian"].email)
        db.add_all([pupil, *groups]); await db.flush()
        for r, role in (("student", "student"), ("guardian", "parent"), ("teacher", "teacher"), ("other", "teacher")):
            db.add(Membership(organisation_id=org.id, user_id=u[r].id, role=MembershipRole(role)))
        db.add(Enrollment(class_group_id=groups[0].id, student_id=pupil.id))
        for idx, g in enumerate(groups):
            db.add(TimetableSlot(organisation_id=org.id, class_group_id=g.id, weekday=0, start_time="12:30",
                                 end_time="13:30", subject=g.name))
            for offset, state in ((0, "scheduled"), (7, "ended")):
                db.add(LiveClassSession(organisation_id=org.id, class_group_id=g.id, title=g.name, status=state,
                                        scheduled_start=now+timedelta(days=offset), room_name=f"room-{idx}-{offset}",
                                        delivery_mode="online", recording_url="https://example.test/recording" if offset else None))
        db.add(DirectMessage(sender_user_id=u["teacher"].id, recipient_email=u["guardian"].email, subject="Course", body="A"))
        db.add(DirectMessage(sender_user_id=u["guardian"].id, recipient_email=u["teacher"].email, subject="Course", body="B"))

    app = FastAPI(); app.include_router(router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://test/mobile/") as c:
        async def req(role, route, code=200, method="GET", **kw):
            token = create_token(subject=str(u[role].id), token_type="access") if role else ""
            res = await c.request(method, route, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
            assert res.status_code == code, (role,route,res.status_code,res.text)
            return res
        window = {"start": (now-timedelta(hours=1)).isoformat(), "end": (now+timedelta(days=1)).isoformat()}
        for who,role in (("student","student"),("teacher","teacher"),("guardian","parent")):
            agenda = (await req(who,"agenda",params={**window,"role":role})).json()
            assert [s["title"] for s in agenda["sessions"]] == ["Assigned"] and agenda["slots"][0]["weekday"] == 0
            assert len(agenda["classes"]) == len(agenda["slots"]) == 1
            recs = (await req(who,"recordings",params={"role":role})).json()
            assert [r["title"] for r in recs] == ["Assigned"]
        await req("guardian","agenda",404,params={**window,"role":"parent","child_id":pupil.id+123})
        await req("student","agenda",400,params={**window,"role":"student","end":window["start"]})
        async with Session.begin() as db:
            tutor = TutorProfile(user_id=u["other"].id, display_name="Tutor", slug="test-tutor")
            db.add(tutor); await db.flush()
            course = TutorOffering(tutor_profile_id=tutor.id, title="Course")
            db.add(course); await db.flush()
            booking = TutorBooking(offering_id=course.id, student_name=pupil.full_name,
                                   parent_user_id=u["guardian"].id, parent_email=u["guardian"].email, status="Confirmed")
            db.add(booking); await db.flush()
            db.add(TutorBookingMember(booking_id=booking.id, user_id=u["student"].id))
            db.add(LiveClassSession(tutor_profile_id=tutor.id, offering_id=course.id, scheduled_start=now,
                                    title="Differently titled room", room_name="tutor-room", delivery_mode="online"))
        for who,role in (("guardian","parent"),("student","student"),("other","tutor")):
            query = {**window, "role":role}
            if who == "guardian":
                query["child_id"] = pupil.id
            data = (await req(who,"agenda",params=query)).json()
            assert {s["offering_id"] for s in data["sessions"] if s["offering_id"]} == {course.id}
            assert data["booking_offerings"] == ({str(booking.id):course.id} if role == "parent" else {})
        assert not any(s["offering_id"] for s in (await req("teacher","agenda",params={**window,"role":"teacher"})).json()["sessions"])
        roster = f"roster/{groups[0].id}"
        sid = pupil.id
        assert [s["student_id"] for s in (await req("teacher",roster)).json()] == [sid]
        await req("student",roster,403); await req("other",roster,403)
        obs = f"{roster}/{sid}/observations"
        data = {"kind":"note","title":"Progress","details":"قراءة جيدة","share":False}
        await req("other",obs,403,method="POST",json=data)
        await req("teacher",obs,201,method="POST",json=data)
        await req("teacher",obs,201,method="POST",json={**data,"share":True})
        await req("teacher",obs,201,method="POST",json={**data,"kind":"safeguarding","title":"Concern"})
        detail = (await req("teacher",f"{roster}/{sid}")).json()
        assert len(detail["notes"]) == 2 and not detail["submissions"]
        async with Session() as db:
            published = await db.scalar(select(ProgressEntry.id).where(ProgressEntry.published.is_(True)))
            private = await db.scalar(select(ProgressEntry.id).where(ProgressEntry.published.is_(False)))
            assert (await db.scalar(select(SafeguardingCase))).created_by_user_id == u["teacher"].id
        for who in ("student","guardian"):
            result = await req(who,f"reports/{published}")
            assert data["details"] in result.text and "attachment;" in result.headers["content-disposition"]
            await req(who,f"reports/{private}",404)
        await req("other",f"reports/{published}",404); await req(None,f"reports/{published}",401)
        inbox = (await req("guardian","messages")).json()
        assert {m["peer_email"] for m in inbox} == {u["teacher"].email} and {m["mine"] for m in inbox} == {True,False}
        assert not (await req("other","messages")).json()
    await engine.dispose()
    print("PASS: dated agenda, recordings, class scope, history, notes, safeguarding, authorized downloads, peer conversations")


if __name__ == "__main__":
    if sys.argv[1:] == ["--worker"]:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        asyncio.run(run())
    else:
        test_mobile_dashboards()
