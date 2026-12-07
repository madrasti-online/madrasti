"""Signed local HTTP regression: two classes in one school, no SFU or outbound push."""
import asyncio
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import subprocess
import sys
from unittest.mock import patch


async def run():
    os.environ.update(DATABASE_URL="sqlite+aiosqlite:///:memory:", LIVEKIT_ENABLED="true",
                      LIVEKIT_API_KEY="test", LIVEKIT_API_SECRET="local-school-test".ljust(40, "x"),
                      CLASSROOM_TEACHER_CODE="local-shared-code", ENVIRONMENT="test")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import httpx
    from fastapi import APIRouter, FastAPI
    from sqlalchemy import select
    from app.core.security import create_token
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session, engine
    from app.models import (AppNotification, AttendanceMark, ClassGroup, DevicePushToken, Enrollment, GlobalRole,
                            LiveClassSession, Membership, MembershipRole as R, Organisation, StudentProfile, User)
    from app.modules.academic import register as academic
    from app.modules.classroom import register as classroom
    from app.modules.learning.mobile_dashboards import router as mobile
    from app.modules.ops import register as ops

    assert engine.url.database == ":memory:"
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    now = datetime.now(timezone.utc)
    window = {"start": (now-timedelta(hours=1)).isoformat(), "end": (now+timedelta(days=1)).isoformat()}
    roles = {"teacherA": R.teacher, "teacherB": R.teacher, "A": R.student, "B": R.student, "parent": R.parent,
             "otherParent": R.parent, "manager": R.school_manager, "admin": R.school_admin, "inactive": R.student,
             "unlinked": R.student, "accountant": R.accountant}
    async with Session.begin() as db:
        school = Organisation(name="Shared school", slug="local-school", management_demo=True)
        other = Organisation(name="Other school", slug="other-school", management_demo=True)
        users = {k: User(email=f"{k.lower()}@local.invalid", full_name=k, password_hash="unused")
                 for k in (*roles, "platform", "foreign", "legacyParent")}
        users["platform"].global_role = GlobalRole.platform_admin
        db.add_all([school, other, *users.values()])
        await db.flush()
        db.add_all(Membership(user_id=users[k].id, role=r, organisation_id=school.id) for k, r in roles.items())
        db.add(Membership(user_id=users["foreign"].id, role=R.school_admin, organisation_id=other.id))
        db.add(Membership(user_id=users["teacherA"].id, role=R.parent, organisation_id=school.id))
        db.add_all(DevicePushToken(user_id=u.id, token=f"local-only-{u.id}") for u in users.values())
        groups = {k: ClassGroup(organisation_id=school.id, name=k, teacher_user_id=users[f"teacher{k}"].id)
                  for k in "AB"}
        db.add_all(groups.values())
        pupils = {}
        for label, uid, guardian, org in [
                ("A", "A", "parent", school), ("sibling", None, "parent", school), ("teacherChild", None, "teacherA", school),
                ("legacyGuardianChild", None, "legacyParent", school), ("B", "B", "otherParent", school),
                ("inactive", "inactive", None, school), ("badSchool", "foreign", "unlinked", other)]:
            p = StudentProfile(organisation_id=org.id, full_name=label, user_id=users[uid].id if uid else None,
                               guardian_email=users[guardian].email.upper() if guardian else None,
                               status="Inactive" if label == "inactive" else "Active")
            pupils[label] = p
            db.add(p)
        await db.flush()
        db.add_all(Enrollment(student_id=p.id, class_group_id=groups["B" if k == "B" else "A"].id)
                   for k, p in pupils.items())
        db.add(Enrollment(student_id=pupils["B"].id, class_group_id=groups["A"].id, status="Inactive"))
        room_b = LiveClassSession(organisation_id=school.id, class_group_id=groups["B"].id, title="B room",
                                  room_name="school-b", scheduled_start=now, host_user_id=users["teacherA"].id)
        db.add(room_b)  # historical creator does not confer current teaching rights

    app = FastAPI()
    routes = APIRouter()
    classroom(routes)
    app.include_router(routes)
    for api, prefix in [(academic, "/academic"), (ops, "/ops")]:
        routes = APIRouter()
        api(routes)
        app.include_router(routes, prefix=prefix)
    app.include_router(mobile)
    headers = {k: {"Authorization": "Bearer " + create_token(subject=str(u.id), token_type="access")}
               for k, u in users.items()}
    with patch("app.modules.classroom.send_expo_push", autospec=True) as push:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://local") as http:
            async def req(k, method, url, code=200, **kw):
                r = await http.request(method, url, headers=headers.get(k), **kw)
                assert r.status_code == code, (k, method, url, r.status_code, r.text)
                return r.json()

            ga, gb = groups["A"].id, groups["B"].id
            for k, ids in (("teacherA", {ga}), ("teacherB", {gb}), ("manager", {ga, gb}), ("platform", {ga, gb})):
                opts = await req(k, "GET", "/school/host-classes", params={"organisation_id": school.id})
                assert {c["id"] for c in opts["classes"]} == ids and opts["organisation_id"] == school.id
            roster_url = f"/academic/classes/{ga}/roster"
            for k in ("teacherB", "accountant", "B", "otherParent"):
                await req(k, "GET", roster_url, 403)
                await req(k, "GET", f"/academic/classes/{ga}", 403)
                await req(k, "POST", f"/academic/classes/{ga}/enrollments", 403, json={"student_id": pupils["B"].id})
            for k in ("teacherA", "manager", "platform"):
                roster = await req(k, "GET", roster_url, params={"organisation_id": school.id})
                assert {r["student_id"] for r in roster} == {pupils[s].id for s in ("A","sibling","teacherChild","legacyGuardianChild")}

            payload = {"title": "Scoped reading", "class_group_id": ga, "room_name": "school-a"}
            for k in ("teacherB", "B", "unlinked", "otherParent", "foreign"):
                await req(k, "POST", "/sessions", 403, json={**payload, "start_now": True},
                          params={"organisation_id": school.id})
            row = await req("manager", "POST", "/sessions", 201, json=payload)
            sid = row["id"]
            base = f"/sessions/{sid}"
            browser = {"name":"Fixture", "identity":"fixture", "room":row["room_name"]}
            teacher = {"role":"teacher", "teacher_code":"local-shared-code"}
            for k in ("teacherB", "B", "unlinked", "otherParent", "foreign", "accountant", "inactive"):
                await req(k, "POST", base+"/start", 403)
                await req(k, "POST", base+"/end", 403)
                await req(k, "POST", base+"/join", 403, json=teacher)
                await req(k, "POST", base+"/join", 403, json={"role":"student", "use_free_demo":True})
                for role in ("teacher", "student"):
                    await req(k, "POST", "/livekit/token", 403, json={**browser, **teacher, "role":role})
                await req(k, "GET", base+"/joins", 403)
                access = await req(k, "GET", f"/access/{sid}")
                assert not access["can_join"] and not access["paid"]
            await req(None, "POST", "/livekit/token", 403, json={**browser, **teacher})
            await req("teacherA", "POST", f"/sessions/{room_b.id}/start", 403)
            assert not push.called
            for k, who, expect in [("A", "student", {sid}), ("parent", "parent", {sid}),
                                   ("B", "student", {room_b.id}), ("otherParent", "parent", {room_b.id}),
                                   ("legacyParent", "parent", {sid}), ("teacherA", "teacher", {sid}),
                                   ("teacherB", "teacher", {room_b.id}), ("manager", "teacher", {sid, room_b.id})]:
                agenda = await req(k, "GET", "/mobile/agenda", params={"role":who, **window})
                assert {s["id"] for s in agenda["sessions"]} == expect
                assert {s["id"] for s in await req(k, "GET", "/sessions/live")} == expect
                if who == "teacher":
                    assert {s["id"] for s in await req(k, "GET", "/sessions")} == expect
                    assert {s["id"] for s in await req(k, "GET", "/sessions/live?host_scope=teacher")} == expect
            for k in ("A", "parent", "legacyParent"):
                assert (await req(k, "GET", f"/access/{sid}"))["can_join"]
                await req(k, "POST", base+"/start", 403)
                await req(k, "POST", base+"/join", 403, json=teacher)
            await req("teacherA", "POST", "/livekit/token", json={**browser, "role":"teacher"})
            first = await req("manager", "POST", base+"/start")
            assert (await req("teacherA", "POST", base+"/start"))["started_at"] == first["started_at"]
            recipients = {users[k].id for k in ("A","parent","legacyParent","teacherA","admin","manager")}
            assert push.call_count == 1
            assert set(push.call_args.kwargs["tokens"]) == {f"local-only-{n}" for n in recipients}
            assert push.call_args.kwargs["data"]["class_group_id"] == ga
            async with Session() as db:
                notes = list(await db.scalars(select(AppNotification.user_id)))
                assert set(notes) == recipients and len(notes) == len(recipients)
            for k in ("A","parent","legacyParent"):
                assert (await req(k, "POST", base+"/join", json={}))["access_via"] == "member"
                assert (await req(k, "POST", "/livekit/token", json=browser))["access_via"] == "member"
            assert (await req("platform", "POST", base+"/join", json={}))["role"] == "teacher"
            await req("A", "GET", base+"/joins", 403)  # not the staff attendance history
            assert await req("admin", "GET", base+"/joins")
            await req("admin", "GET", "/ops/admin/online-classes", 403)
            assert {s["id"] for s in await req("platform", "GET", "/ops/admin/online-classes")} == {sid, room_b.id}
            ended = await req("admin", "POST", base+"/end", json={"emergency":True})
            assert ended["notified"] == len(recipients) and push.call_count == 2
            assert (await req("admin", "POST", base+"/end", json={"emergency":True}))["notified"] == 0
            async with Session.begin() as db:
                (await db.get(LiveClassSession, sid)).recording_url = "https://local.invalid/recording"
                marks = list(await db.scalars(select(AttendanceMark.student_id)))
                assert set(marks) == {pupils[k].id for k in ("A","sibling","legacyGuardianChild")}
                assert len(marks) == len(set(marks))
            for k, role, allowed in (("B","student",False), ("A","student",True), ("teacherB","teacher",False),
                                     ("teacherA","teacher",True), ("otherParent","parent",False)):
                recs = await req(k, "GET", "/mobile/recordings", params={"role":role})
                assert (sid in {s["id"] for s in recs}) == allowed
            whole = await req("teacherA","POST","/sessions",201,json={"title":"Assembly","start_now":True})
            assert whole["class_group_id"] is None
            assert set(push.call_args.kwargs["tokens"]) == {f"local-only-{users[k].id}" for k in roles}
            for k in ("B","otherParent","accountant"):
                assert (await req(k, "POST", f"/sessions/{whole['id']}/join", json={}))["access_via"] == "member"
            await req("legacyParent", "POST", f"/sessions/{whole['id']}/join", 403, json={})
    await engine.dispose()
    print("PASS: class-specific school access, targeted push and notification dedupe, roster, management and school-wide rooms")


def test_school_classroom_scope():
    subprocess.run([sys.executable, __file__], check=True)


if __name__ == "__main__":
    asyncio.run(run())
