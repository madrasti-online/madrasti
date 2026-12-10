"""HTTP + foreign-key-enforced SQLite regressions. No external service or production writes."""
import asyncio
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path


async def run(database):
    os.environ.update(DATABASE_URL=f"sqlite+aiosqlite:///{database.as_posix()}",
                      ENVIRONMENT="test", LIVEKIT_ENABLED="true", LIVEKIT_API_KEY="test",
                      LIVEKIT_API_SECRET="local-token-signing-key".ljust(40, "x"))
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import httpx
    from fastapi import APIRouter, FastAPI
    from sqlalchemy import event, func, select, text
    from app.core.security import create_token
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session, engine
    from app.models import (AppNotification, DevicePushToken, LiveClassJoin, LiveClassSession, Membership,
                            MembershipRole, Organisation, StudentProfile, TutorBooking, TutorOffering, TutorProfile, User)
    from app.modules import classroom
    from app.modules.tutor_tools import TutorBookingMember
    from app.services import tutor_connections as telemetry, tutor_occurrences as policy, tutor_sessions
    from livekit import api as lk

    assert engine.url.drivername == "sqlite+aiosqlite" and Path(engine.url.database) == database

    @event.listens_for(engine.sync_engine, "connect")
    def enable_fks(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        assert await conn.scalar(text("PRAGMA foreign_keys")) == 1
    start = datetime(2026, 6, 1, 15, 15, tzinfo=timezone.utc)
    clock = [start - timedelta(minutes=15, microseconds=1)]
    policy.utcnow = tutor_sessions.utcnow = lambda: clock[0]
    pushes = []
    classroom.send_expo_push = lambda **kwargs: pushes.append(kwargs)

    class FakeSFU:
        """Real signed room JWTs and DB; replace only external LiveKit RoomService RPCs."""
        def __init__(self):
            self.room, self.people, self.outage = self, {}, False
            self.closed, self.lookups = 0, []

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            self.closed += 1

        def availability(self):
            if self.outage:
                raise TimeoutError("simulated offline control plane")

        async def get_participant(self, q):
            self.availability()
            self.lookups.append(q.identity)
            p = self.people.get((q.room, q.identity))
            if not p:
                raise lk.TwirpError("not_found", "Not connected", status=404)
            return p

        async def list_rooms(self, q):
            self.availability()
            return lk.ListRoomsResponse(rooms=[lk.Room(name=name) for name in set(q.names)
                                              if any(room == name for room, _ in self.people)])

        async def list_participants(self, q):
            return lk.ListParticipantsResponse(participants=[p for (room, _), p in self.people.items() if room == q.room])

        def participant(self, grant, state):
            subject = grant["identity"]
            self.people[grant["room"], subject] = lk.ParticipantInfo(identity=subject, state=state,
                                                                    joined_at=int(clock[0].timestamp()))

    sfu = FakeSFU()
    telemetry.server = lambda: sfu
    async with Session.begin() as db:
        names = ["host", "wrong", "parent", "member", "absentee", "unconfirmed", "guardian",
                 "legacy child", "sibling", "other offering", "legacy guest"]
        users = {name: User(full_name=name, email=f"{i}@local.invalid", password_hash="unused")
                 for i, name in enumerate(names)}
        org = Organisation(name="School", slug="test")
        db.add_all([org, *users.values()])
        await db.flush()
        host, wrong = [TutorProfile(user_id=users[n].id, display_name=n, slug=n, timezone="America/New_York")
                       for n in ("host", "wrong")]
        db.add_all([host, wrong])
        await db.flush()
        course = TutorOffering(tutor_profile_id=host.id, title="Weekly", start_time="11:15", end_time="12:45")
        other = TutorOffering(tutor_profile_id=host.id, title=course.title, start_time="11:15", end_time="12:45")
        recur = TutorOffering(tutor_profile_id=host.id, title="Saturday", days_of_week="Sat",
                              start_time="23:30", end_time="01:00")
        db.add_all([course, other, recur])
        await db.flush()

        def booking(c, parent, label):
            return TutorBooking(offering_id=c.id, parent_user_id=users[parent].id,
                                parent_email=users[parent].email, student_name=label, status="Confirmed")

        paid = booking(course, "parent", "sibling")  # accepted ID takes precedence over legacy label
        legacy = booking(course, "guardian", "legacy child")
        unrelated = booking(other, "other offering", "other offering")
        db.add_all([paid, legacy, unrelated])
        await db.flush()
        # A buyer, an explicitly linked learner and a guardian can be separate accounts.
        for n in ("member", "absentee", "unconfirmed"):
            db.add(TutorBookingMember(booking_id=paid.id, user_id=users[n].id))
        for child, guardian in (("member", "other offering"), ("sibling", "parent"), ("legacy child", "guardian")):
            db.add(StudentProfile(organisation_id=org.id, full_name=child, user_id=users[child].id,
                                  guardian_email=users[guardian].email))
        for n in names:
            db.add(DevicePushToken(user_id=users[n].id, token=f"local-{n}"))

        def room(key, at, status="scheduled", **extra):
            s = LiveClassSession(title=course.title, room_name=key, tutor_profile_id=host.id, offering_id=course.id,
                                 scheduled_start=at, status=status, **extra)
            db.add(s)
            return s

        current = room("now", start)
        future = room("week-later", start + timedelta(days=7))
        rollback = room("atomic", start + timedelta(days=8))
        cancelled_live = room("cancel-live", start, "live", started_at=start)
        ago = start - timedelta(days=400)
        old = room("old", ago, "ended", started_at=ago + timedelta(minutes=3), ended_at=ago + timedelta(minutes=30))
        missed = room("missed", ago - timedelta(hours=5))
        stale = room("stale", ago - timedelta(hours=3), "live", started_at=ago - timedelta(hours=3))
        cancelled_old = room("cancelled-old", ago + timedelta(hours=2), "cancelled")
        other_host = LiveClassSession(title="Private", room_name="wrong-owner", tutor_profile_id=wrong.id,
                                      scheduled_start=ago, status="ended")
        school = LiveClassSession(title="School-wide", room_name="school", organisation_id=org.id,
                                  scheduled_start=datetime.now(timezone.utc) + timedelta(minutes=14))
        db.add_all([other_host, school, Membership(user_id=users["member"].id, organisation_id=org.id,
                                                 role=MembershipRole.student)])
        await db.flush()
        db.add_all([LiveClassJoin(session_id=old.id, user_id=u.id, display_name=name, role=role) for u, name, role in (
            (users["legacy guest"], users["legacy guest"].email, "student"),
            (users["legacy guest"], users["legacy guest"].email, "student"), (users["host"], "Host", "teacher"))])
        db.add(LiveClassJoin(session_id=other_host.id, user_id=users["sibling"].id, display_name="Private", role="student"))

    prefix = "/modules/classroom"
    router = APIRouter(prefix=prefix)
    classroom.register(router)
    app = FastAPI()
    app.include_router(router)
    async with httpx.AsyncClient(base_url="http://local", transport=httpx.ASGITransport(
        app=app, raise_app_exceptions=False,
    )) as client:
        async def req(who, method, path, status=200, **kwargs):
            headers = {"Authorization": "Bearer " + create_token(subject=str(users[who].id),
                       token_type="access")} if who else {}
            r = await client.request(method, prefix + path, headers=headers, **kwargs)
            assert r.status_code == status, (method, path, status, r.status_code, r.text if not r.is_success else "ok")
            return r.json() if status != 500 else None

        # Actual legacy dates, including all terminal states, no recurrence backfill or cross-owner rows.
        period = {"start": str(ago.date()), "end": str((ago + timedelta(days=1)).date())}
        history_week = await req("host", "GET", "/tutor/calendar", params=period)
        assert history_week["timezone"] == "America/New_York" and history_week["server_now"] == clock[0].isoformat()
        rows = {r["id"]: r for r in history_week["sessions"]}
        assert set(rows) == {old.id, missed.id, stale.id, cancelled_old.id}
        assert rows[old.id]["duration_minutes"] == 27 and rows[stale.id]["duration_minutes"] == 90
        assert all(not r["can_cancel"] and not r["can_join"] and r["is_past"] for r in rows.values())
        assert not {r["id"] for r in (await req("wrong", "GET", "/tutor/calendar", params=period))["sessions"]} & rows.keys()
        await req("parent", "GET", "/tutor/calendar", 403, params=period)
        await req("host", "GET", "/tutor/calendar", 422, params={"start": "2026-01-01"})
        # Midnight local date across DST (Nov 1 falls back), and explicit offset at midnight.
        params = {"start": "2026-10-31", "end": "2026-11-01"}
        dated = (await req("host", "GET", "/tutor/calendar", params=params))["sessions"]
        assert len(dated) == 1 and dated[0]["scheduled_start"] == "2026-11-01T03:30:00+00:00"
        assert dated[0]["scheduled_end"] == "2026-11-01T05:00:00+00:00"
        assert (await req("host", "GET", "/tutor/calendar", params=params))["sessions"] == dated
        assert not (await req("host", "GET", "/tutor/calendar", params={
            "start": "2026-10-31T00:00:00+00:00", "end": "2026-11-01T00:00:00+00:00"
        }))["sessions"]
        for s in (missed, old, stale):
            await req("host", "POST", f"/sessions/{s.id}/cancel", 409, json={"reason": "old"})
        report = f"/sessions/{old.id}/attendance-history"
        await req(None, "GET", report, 401)
        for outsider in ("wrong", "member", "parent"):
            await req(outsider, "GET", report, 404)
        historic = await req("host", "GET", report)
        assert not historic["attendance_known"] and historic["attendees"] == [{"name": "Student", "status": "unknown"}]
        assert not (await req("host", "GET", f"/sessions/{missed.id}/attendance-history"))["attendees"]
        await req("host", "GET", f"/sessions/{school.id}/attendance-history", 404)
        await req("member", "POST", f"/sessions/{school.id}/join", 409, json={"role": "student"})
        async with Session.begin() as db:
            (await db.get(LiveClassSession, school.id)).scheduled_start = datetime.now(timezone.utc) + timedelta(seconds=55)
        assert (await req("member", "POST", f"/sessions/{school.id}/join", json={"role": "student"}))["access_via"] == "member"

        async def cancel(s, who="host", reason="A reason for exactly one occurrence", status=200):
            return await req(who, "POST", f"/sessions/{s.id}/cancel", status, json={"reason": reason})

        # Cancellation well before opening; a failed inbox insert rolls everything back.
        await cancel(future, "wrong", status=404)
        await cancel(future, "member", status=404)
        def fail_write(_mapper, _conn, value):
            if value.kind == "class_cancelled":
                raise RuntimeError("Injected local failure")
        event.listen(AppNotification, "before_insert", fail_write)
        try:
            await cancel(rollback, status=500)
        finally:
            event.remove(AppNotification, "before_insert", fail_write)
        async with Session() as db:
            assert (await db.get(LiveClassSession, rollback.id)).status == "scheduled"
            assert not await db.get(policy.TutorOccurrenceFacts, rollback.id)
            assert not await db.scalar(select(func.count()).select_from(AppNotification))
        assert not pushes
        result = await asyncio.gather(cancel(future), cancel(future))
        recipients = {"parent", "member", "absentee", "unconfirmed", "guardian", "legacy child"}
        assert sorted(x["notified"] for x in result) == [0, len(recipients)]
        assert (await cancel(future, reason="different retry"))["notified"] == 0
        assert len(pushes) == 1 and set(pushes[0]["tokens"]) == {f"local-{n}" for n in recipients}
        async with Session() as db:
            f = await db.get(policy.TutorOccurrenceFacts, future.id)
            assert f.cancellation_reason == "A reason for exactly one occurrence"
            notes = (await db.scalars(select(AppNotification))).all()
            assert len(notes) == len(recipients) and {n.user_id for n in notes} == {users[n].id for n in recipients}
            assert (await db.get(LiveClassSession, current.id)).status == "scheduled"
        cancelled = await req("host", "GET", f"/sessions/{future.id}/attendance-history")
        assert not cancelled["attendance_known"] and {r["status"] for r in cancelled["attendees"]} == {"unknown"}

        url = f"/sessions/{current.id}"
        lobby = {"room": current.room_name, "name": "Participant", "identity": "local"}
        async def join(who, role, status):
            return await req(who, "POST", url + "/join", status, json={"role": role})
        await req("wrong", "POST", url + "/start", 403)
        await req("host", "GET", url + "/attendance-history", 409)
        for role, who in (("teacher", "host"), ("student", "member")):
            await join(who, role, 409)
            await req(who, "POST", "/livekit/token", 409, json={**lobby, "role": role})
        await req("host", "POST", url + "/start", 409)
        await req("host", "POST", "/tutor/start", 409, json={"offering_id": course.id})
        assert not (await req("member", "GET", f"/access/{current.id}"))["can_join"]
        clock[0] += timedelta(microseconds=1)  # exactly -15:00, still before teacher launch
        assert current.id in {r["id"] for r in await req("member", "GET", "/sessions/live")}
        assert (await req("member", "GET", f"/access/{current.id}"))["can_join"]
        sfu.outage = True  # network unavailable but a paid pupil still gets their normal JWT
        member_grant = await join("member", "student", 200)
        await join("unconfirmed", "student", 200)
        await req("host", "POST", url + "/start")
        lobby_grant = await req("member", "POST", "/livekit/token", json={**lobby, "role": "student",
                                  "identity": telemetry.identity(current.id, users["absentee"].id, "student")})
        assert lobby_grant["identity"] == member_grant["identity"]  # browser cannot nominate somebody else
        host_grant = await join("host", "teacher", 200)
        assert all(a["status"] == "unknown" for a in (await req("host", "GET", url+"/attendance-history"))["attendees"])
        async def ack(token, status=200):
            r = await client.post(prefix + "/livekit/confirm-connection", headers={"Authorization": "Bearer " + token})
            assert r.status_code == status, (r.status_code, status)
            return r.json().get("confirmed")
        await ack("invalid", 401)
        await ack(create_token(subject=str(users["host"].id), token_type="access"), 401)
        unrelated = classroom._mint_token(identity=member_grant["identity"], room=future.room_name,
                                          is_teacher=False, name="Test")
        await ack(unrelated, 403)
        await ack(member_grant["token"], 503)
        sfu.outage = False
        assert not await ack(member_grant["token"])  # valid signed admission but not in the SFU
        sfu.participant(member_grant, lk.ParticipantInfo.JOINED)  # signaling only, not active media
        assert not await ack(member_grant["token"])
        sfu.participant(member_grant, lk.ParticipantInfo.ACTIVE)
        assert await ack(member_grant["token"])
        before = len(sfu.lookups)
        assert await ack(member_grant["token"]) and len(sfu.lookups) == before
        sfu.participant(host_grant, lk.ParticipantInfo.ACTIVE)  # client never calls the callback
        await telemetry.reconcile(Session)
        assert await telemetry.reconcile(Session) == 0  # pending work leased, confirmed work removed
        sfu.people.clear()  # crash/disconnect: the next history read still sees verified evidence
        async with Session() as db:
            C = telemetry.TutorParticipantConnection
            assert await db.scalar(select(func.count()).select_from(C).where(C.connected_at.is_not(None))) == 2
        present = (await req("host", "GET", url + "/attendance-history"))["attendees"]
        assert [p["name"] for p in present if p["status"] == "present"] == ["member"]
        assert not any(p["status"] == "absent" for p in present)  # still live, no early absence
        delegated = await req("host", "POST", f"/sessions/{cancelled_live.id}/join", json={"role": "teacher"})
        sfu.participant(delegated, lk.ParticipantInfo.ACTIVE)
        assert await ack(delegated["token"])
        clock[0] = start + timedelta(minutes=89, seconds=59)
        await join("member", "student", 200)
        assert (await cancel(cancelled_live))["notified"] == len(recipients)
        assert all(a["status"] != "absent" for a in (
            await req("host", "GET", f"/sessions/{cancelled_live.id}/attendance-history"))["attendees"])
        clock[0] += timedelta(seconds=1)  # exactly scheduled end
        await join("host", "teacher", 409)
        await join("member", "student", 409)
        await req("member", "POST", "/livekit/token", 409, json={**lobby, "role": "student"})
        await cancel(current, status=409)
        # Changing the current booking/status/name/duration cannot rewrite the already-held class.
        async with Session.begin() as db:
            (await db.get(TutorBooking, paid.id)).status = "Cancelled"
            (await db.get(User, users["member"].id)).full_name = "New name"
            (await db.get(TutorOffering, course.id)).end_time = "17:15"
            db.add(booking(course, "sibling", "New enrolment"))
        actual = await req("host", "GET", url + "/attendance-history")
        assert actual["attendance_basis"] == "participant_connected" and not actual["attendance_known"]
        assert actual["attendees"] == [{"name": "absentee", "status": "absent"}, {"name": "legacy child", "status": "unknown"},
                                       {"name": "member", "status": "present"}, {"name": "unconfirmed", "status": "unknown"}]
        assert all(set(r) == {"name", "status"} for r in actual["attendees"])
        assert not (await req("host", "GET", f"/access/{current.id}"))["can_join"]
        rows = (await req("host", "GET", "/tutor/calendar", params={"start": "2026-06-01", "end": "2026-06-02"}))["sessions"]
        elapsed = next(r for r in rows if r["id"] == current.id)
        assert elapsed["duration_minutes"] == 90 and elapsed["is_past"] and not elapsed["can_cancel"]
        await telemetry.reconcile(Session)
        async with Session() as db:
            C = telemetry.TutorParticipantConnection
            assert not await db.scalar(select(func.count()).select_from(C).where(C.session_id == current.id,
                                                                                  C.connected_at.is_(None)))
        # Idle observers do no network work. Shutdown cancels an in-flight SFU
        # probe, closes its SDK session, and leaves a bounded, retryable lease.
        close_count = sfu.closed
        assert await telemetry.reconcile(Session) == 0 and sfu.closed == close_count
        async with Session.begin() as db:
            uid = users["sibling"].id
            db.add(C(session_id=rollback.id, user_id=uid, role="student",
                     identity=telemetry.identity(rollback.id, uid, "student"),
                     probe_after=clock[0], probe_until=clock[0] + timedelta(minutes=2)))
        waiting = asyncio.Event()
        async def hold(_query):
            waiting.set()
            await asyncio.Event().wait()
        sfu.list_rooms = hold
        worker = asyncio.create_task(telemetry.observer(Session))
        await asyncio.wait_for(waiting.wait(), 3)
        worker.cancel()
        try:
            await worker
        except asyncio.CancelledError:
            pass
        assert sfu.closed == close_count + 1 and not await telemetry.reconcile(Session)
    await engine.dispose()
    print("PASS: dated calendar, atomic cancellation, verified SFU attendance, outage recovery, retries and cleanup.")


def test_tutor_occurrence_workflows():
    subprocess.run([sys.executable, str(Path(__file__).resolve())], check=True)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        asyncio.run(run(Path(tmp) / "tutor-test.sqlite"))
