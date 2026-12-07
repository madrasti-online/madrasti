"""HTTP regression: real bearer auth, room tokens, payment gate and single-occurrence cancellation.

Run `python apps/api/scripts/test_classroom_sessions.py` with API requirements and aiosqlite.
Uses only an in-memory DB and local ASGI transport, never an SFU or a push server.
"""
import asyncio
import os
import sys
from pathlib import Path


async def main():
    os.environ.update(DATABASE_URL="sqlite+aiosqlite:///:memory:", LIVEKIT_ENABLED="true",
                      LIVEKIT_API_KEY="test", LIVEKIT_API_SECRET="local-test-key".ljust(40, "x"),
                      ENVIRONMENT="test")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import httpx
    from fastapi import APIRouter, FastAPI
    from sqlalchemy import func, select
    from app.core.security import create_token
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal, engine
    from app.models import (AppNotification, LiveClassDemoRedemption, LiveClassSession, Membership,
                            MembershipRole, Organisation, TutorBooking, TutorOffering, TutorProfile, User)
    from app.modules.classroom import register
    from app.modules.learning.mobile_dashboards import router as dashboard_router
    from app.modules.tutor_tools import register as register_tutor_tools

    assert engine.url.drivername == "sqlite+aiosqlite" and engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with AsyncSessionLocal() as db:
        users = [User(email=f"{n}@local.invalid", full_name=n, password_hash="unused") for n in
                 ("host", "other", "parent", "demo", "teacher")]
        db.add_all(users)
        org = Organisation(name="School", slug="test-noor")
        db.add(org)
        await db.flush()
        host, other, parent, demo, teacher = users
        db.add(Membership(user_id=teacher.id, organisation_id=org.id, role=MembershipRole.teacher))
        tutor = TutorProfile(user_id=host.id, display_name="Host", slug="host", max_free_demos=1)
        db.add_all([tutor, TutorProfile(user_id=other.id, display_name="Other", slug="other")])
        await db.flush()
        offering = TutorOffering(tutor_profile_id=tutor.id, title="Weekly", days_of_week="Mon,Tue,Wed,Thu,Fri,Sat,Sun")
        db.add(offering)
        await db.flush()
        db.add(TutorBooking(offering_id=offering.id, parent_email=parent.email, parent_user_id=parent.id,
                            student_name="Learner", status="Confirmed"))
        await db.commit()
        def auth(u):
            return {"Authorization": "Bearer " + create_token(subject=str(u.id), token_type="access")}

    app = FastAPI()
    router = APIRouter()
    register(router)
    register_tutor_tools(router)
    app.include_router(router)
    app.include_router(dashboard_router)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://local") as http:
        agenda = (await http.get("/tutor/calendar?weeks=1", headers=auth(host))).raise_for_status().json()
        occurrence, next_one = agenda["sessions"][:2]
        url = f"/sessions/{occurrence['id']}"
        payload = {"reason": "Tutor is unavailable"}
        assert (await http.post(url+"/cancel", json=payload)).status_code == 401
        for outsider in (other, parent, teacher):
            assert (await http.post(url+"/cancel", headers=auth(outsider), json=payload)).status_code == 404
        assert (await http.post(url+"/cancel", headers=auth(host), json={"reason":"  "})).status_code == 422
        result = (await http.post(url+"/cancel", headers=auth(host), json=payload)).raise_for_status().json()
        assert result["status"] == "cancelled" and result["notified"] == 1
        assert (await http.post(url+"/cancel", headers=auth(host), json=payload)).json()["notified"] == 0
        for suffix, data in [("/start",{}),("/join",{"role":"teacher"}),("/end",{})]:
            assert (await http.post(url+suffix, headers=auth(host), json=data)).status_code == 409
        token_data = {"room": occurrence["room_name"], "identity": "guest", "name": "Guest"}
        assert (await http.post("/livekit/token", json=token_data)).status_code == 409
        assert (await http.post("/livekit/token", json={**token_data, "session_id":occurrence["id"]})).status_code == 409
        (await http.get("/tutor/calendar?weeks=1", headers=auth(host))).raise_for_status()
        assert (await http.post("/tutor/start", headers=auth(host), json={"offering_id":offering.id})).status_code == 409
        async with AsyncSessionLocal() as db:
            assert (await db.get(LiveClassSession, next_one["id"])).status == "scheduled"
            assert (await db.get(TutorOffering, offering.id)).status == "Live"
            assert (await db.get(LiveClassSession, occurrence["id"])).status == "cancelled"
            notes = (await db.scalars(select(AppNotification))).all()
            assert len(notes) == 1 and notes[0].user_id == parent.id and payload["reason"] in notes[0].body

        assert (await http.post("/tutor/start", headers=auth(teacher), json={"title":"School"})).status_code == 403
        school = (await http.post("/sessions", headers=auth(teacher), json={"title":"School", "start_now":False})).raise_for_status().json()
        joined = (await http.post(f"/sessions/{school['id']}/join", headers=auth(teacher), json={"role":"teacher"})).raise_for_status().json()
        assert joined["status"] == "live" and joined["token"] and joined["classroom_url"]
        private = (await http.post("/tutor/start", headers=auth(host), json={"title":"Private"})).raise_for_status().json()
        assert private["token"] and private["id"] != school["id"]
        for user, scope, expected in [(teacher,"teacher",school["id"]), (host,"tutor",private["id"])]:
            rows = (await http.get(f"/sessions/live?host_scope={scope}", headers=auth(user))).raise_for_status().json()
            assert {r["id"] for r in rows if r["status"] == "live"} == {expected}
        assert (await http.post(f"/sessions/{private['id']}/cancel", headers=auth(host), json=payload)).status_code == 409
        demo_join = f"/sessions/{private['id']}/join"
        gate = await http.post(demo_join, headers=auth(demo), json={"role":"student"})
        assert gate.status_code == 402 and gate.json()["detail"]["demos_remaining"] == 1
        async with AsyncSessionLocal() as db:
            assert await db.scalar(select(func.count()).select_from(LiveClassDemoRedemption)) == 0
        for use_demo in (True, False, True):
            data = (await http.post(demo_join, headers=auth(demo), json={"role":"student", "use_free_demo":use_demo})).raise_for_status().json()
            assert data["access_via"] == "demo" and data["token"]
        access = (await http.get(f"/access/{private['id']}", headers=auth(demo))).raise_for_status().json()
        assert access["demos_remaining"] == 0 and access["can_join"]
        async with AsyncSessionLocal() as db:
            assert await db.scalar(select(func.count()).select_from(LiveClassDemoRedemption)) == 1
        await check_booking_membership(http, AsyncSessionLocal, auth, org.id, host, parent, other, demo, offering,
                                       next_one["id"], private["id"])
    await engine.dispose()
    print("PASS: classroom admission, booking membership and offering privacy, demo retry, cancellation and notifications.")


async def check_booking_membership(http, sessions, auth, org_id, host, parent, other, old_email_owner, course, next_id, adhoc_id):
    """Two courses, one tutor, real accepted invite and signed native/browser requests."""
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models import AppNotification, LiveClassSession, StudentProfile, TutorBooking, TutorOffering, TutorProfile, User
    from app.modules.tutor_tools import TutorBookingInvite

    now = datetime.now(timezone.utc)
    window = {"start": (now-timedelta(days=1)).isoformat(), "end": (now+timedelta(days=1)).isoformat()}
    async with sessions.begin() as db:
        tutor = await db.get(TutorProfile, course.tutor_profile_id)
        tutor.max_free_demos = 0  # Check paid admission independently of the explicit demo policy.
        stranger_tutor = await db.scalar(select(TutorProfile).where(TutorProfile.user_id == other.id))
        stranger_tutor.max_free_demos = 0
        child = User(email="invited-child@local.invalid", full_name="Invited child", password_hash="unused")
        sibling = User(email="sibling@local.invalid", full_name="Sibling", password_hash="unused")
        # Matching titles must not serve as an offering identifier.
        unrelated = TutorOffering(tutor_profile_id=tutor.id, title=course.title)
        db.add_all([child, sibling, unrelated])
        await db.flush()
        booking = await db.scalar(select(TutorBooking).where(TutorBooking.offering_id == course.id))
        linked_profile = StudentProfile(organisation_id=org_id, user_id=child.id, guardian_email=parent.email,
                                        full_name="School name differs from booking label")
        sibling_profile = StudentProfile(organisation_id=org_id, user_id=sibling.id, guardian_email=parent.email,
                                         full_name=booking.student_name)
        db.add_all([linked_profile, sibling_profile])
        db.add(TutorBookingInvite(booking_id=booking.id, tutor_profile_id=tutor.id, email=child.email,
                                  token="local-invited-child", short_code="TEST1234"))
        # A stale email on a booking with another bound owner must not grant access.
        db.add(TutorBooking(offering_id=unrelated.id, parent_email=child.email, parent_user_id=other.id,
                            student_name=child.full_name, status="Confirmed"))
        def room(label, owner, offering_id, status):
            return LiveClassSession(tutor_profile_id=owner, offering_id=offering_id, title=course.title,
                                    room_name=label, status=status, scheduled_start=now,
                                    recording_url=f"https://example.invalid/{label}" if status == "ended" else None)
        allowed = room("member-allowed", tutor.id, course.id, "live")
        denied = room("member-denied", tutor.id, unrelated.id, "live")
        other_adhoc = room("other-tutor-adhoc", stranger_tutor.id, None, "live")
        recording = room("member-recording", tutor.id, course.id, "ended")
        private_recording = room("other-recording", tutor.id, unrelated.id, "ended")
        db.add_all([allowed, denied, other_adhoc, recording, private_recording])
    async def paid(user, session_id):
        response = await http.get(f"/access/{session_id}", headers=auth(user))
        return response.raise_for_status().json()["paid"]
    async def join(user, session_id):
        return await http.post(f"/sessions/{session_id}/join", headers=auth(user), json={"role": "student"})
    assert not await paid(child, allowed.id)  # Pending invite is not membership.
    accepted = await http.post("/tutor-invites/accept", headers=auth(child), json={"token":"local-invited-child"})
    assert accepted.raise_for_status().json()["booking_id"] == booking.id
    for who, role in [(parent, "parent"), (child, "student")]:
        for id_ in (allowed.id, adhoc_id):
            assert await paid(who, id_)
            assert (await join(who, id_)).raise_for_status().json()["access_via"] == "paid"
        for id_ in (denied.id, other_adhoc.id):
            assert not await paid(who, id_)
            assert (await join(who, id_)).status_code == 402
        public = (await http.get("/sessions/live", headers=auth(who))).raise_for_status().json()
        agenda = (await http.get("/mobile/agenda", headers=auth(who), params={**window,"role":role})).raise_for_status().json()
        for rows in (public, agenda["sessions"]):
            ids = {row["id"] for row in rows}
            assert {allowed.id, adhoc_id} <= ids and not {denied.id, other_adhoc.id} & ids
        recordings = (await http.get("/mobile/recordings", headers=auth(who), params={"role":role})).raise_for_status().json()
        assert {r["id"] for r in recordings} == {recording.id}
        for row, expected in ((allowed, 200), (denied, 402)):
            lobby = await http.post("/livekit/token", headers=auth(who), json={"room":row.room_name,
                                    "name":who.full_name, "identity":f"local-{who.id}", "role":"student"})
            assert lobby.status_code == expected
            if expected == 200:
                assert lobby.json()["access_via"] == "paid"
        filtered = (await http.get("/sessions/live",headers=auth(who),params={"class_id":unrelated.id})).raise_for_status().json()
        assert not filtered

    for selected, entitled in [(linked_profile, True), (sibling_profile, False)]:
        family_agenda = (await http.get("/mobile/agenda",headers=auth(parent),
                         params={**window,"role":"parent","child_id":selected.id})).raise_for_status().json()
        assert (allowed.id in {r["id"] for r in family_agenda["sessions"]}) == entitled
        assert (str(booking.id) in family_agenda["booking_offerings"]) == entitled

    cancelled = await http.post(f"/sessions/{next_id}/cancel",
                                headers=auth(host), json={"reason":"Occurrence only"})
    assert cancelled.raise_for_status().json()["notified"] == 2
    async with sessions.begin() as db:
        recipients = set(await db.scalars(select(AppNotification.user_id).where(
            AppNotification.kind == "class_cancelled", AppNotification.body.contains("Occurrence only"))))
        assert recipients == {child.id, parent.id}
        (await db.get(TutorBooking, booking.id)).status = "Cancelled"
        db.add(TutorBooking(offering_id=course.id, parent_email=old_email_owner.email.upper(),
                            student_name="Legacy", status="Confirmed"))  # no parent_user_id
    for who in (child, parent):
        assert not await paid(who, allowed.id)
        assert (await join(who, allowed.id)).status_code == 402
        visible = (await http.get("/sessions/live", headers=auth(who))).raise_for_status().json()
        assert allowed.id not in {r["id"] for r in visible}
    assert await paid(old_email_owner, allowed.id) and not await paid(old_email_owner, denied.id)


def test_session_workflows():
    # Keep test-only DB / token settings out of the parent pytest process.
    import subprocess
    subprocess.run([sys.executable, str(Path(__file__).resolve())], check=True)


if __name__ == "__main__":
    asyncio.run(main())
