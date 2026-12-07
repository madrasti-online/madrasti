"""Regression + authenticated API acceptance. Run: python scripts/test_seed_mobile_role_demo.py

Requires the API dependencies, httpx and aiosqlite. Uses a new temporary SQLite file
in this worktree, never an inherited DATABASE_URL, API URL, or credentials. Runs in a
child process so imported application settings cannot change another test's target.
"""
import asyncio
from contextlib import closing
import json
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone

ROOT = Path(__file__).resolve().parents[1]
SELF = Path(__file__).resolve()


def test_mobile_role_demo():
    for mode in ("isolated", "shared"):
        subprocess.run([sys.executable, str(SELF), "--isolated-worker", mode], check=True)


async def exercise(path, shared):
    import httpx
    from sqlalchemy import event, select
    from sqlalchemy.engine import make_url
    from app.core.config import settings
    from app.core.security import hash_password
    from app.db.base import Base
    from app.db.session import AsyncSessionLocal as Session, engine
    from app.main import app
    from app.models import (AcademicSemester, AcademicYear, AppNotification, ClassGroup, Enrollment, HomeworkAssignment,
                            LiveClassSession, Membership, MembershipRole, Organisation, SchoolSubscription,
                            StudentProfile, SubscriptionPackage, TutorBooking, TutorOffering, TutorProfile, User)
    from app.modules.school_tools.models import ReportComment
    from seed_mobile_role_demo import EMAILS, SCOPE, ScopeError, seed, target_for

    assert engine.url.database == path.as_posix() and settings.livekit_enabled
    assert target_for(make_url("mysql+aiomysql://local/isolated?charset=utf8mb4")) == "local:3306/isolated"
    try:
        target_for(make_url("mysql+aiomysql://local/isolated?db=other"))
    except ScopeError:
        pass
    else:
        raise AssertionError("A connection query could override the expected target")

    @event.listens_for(engine.sync_engine, "connect")
    def enable_foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

    def snapshot():
        with closing(sqlite3.connect(path)) as db:
            assert db.execute("PRAGMA foreign_key_check").fetchall() == []
            return {name: db.execute(f'SELECT * FROM "{name}" ORDER BY rowid').fetchall()
                    for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}

    def cli(*flags, target=None, success=True):
        p = subprocess.run([sys.executable, str(ROOT / "scripts/seed_mobile_role_demo.py"), "--scope", SCOPE,
                            "--target", target or path.as_posix(), *(["--school-id", "1"] if shared else []), *flags],
                           cwd=path.parent, capture_output=True,
                           text=True, timeout=90)
        if success:
            assert p.returncode == 0, p.stderr
            return json.loads(p.stdout)
        assert p.returncode != 0, p.stdout
        return p.stderr

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        password = secrets.token_urlsafe(24)
        pw_hash = hash_password(password)
        async with Session.begin() as db:
            account_ids = {"tutor": 37, "teacher": 39, "student": 40}
            accounts = {role: User(id=account_ids[role], email=email, full_name=f"Existing {role}", password_hash=pw_hash)
                        for role, email in EMAILS.items()}
            db.add_all(accounts.values())
            other_org = Organisation(id=2, name="Unrelated school", slug="unrelated")
            db.add(other_org)
            await db.flush()
            unrelated_id = other_org.id
            # Match legacy seed_mobile_demo.py: the school teacher ALSO has a tutor row.
            legacy = TutorProfile(id=26, user_id=accounts["teacher"].id, slug="legacy-teacher", display_name="Keep this profile")
            db.add(legacy)
            other_group = ClassGroup(organisation_id=unrelated_id, name="Keep this class")
            db.add(other_group)
            await db.flush()
            db.add(HomeworkAssignment(organisation_id=unrelated_id, class_group_id=other_group.id,
                                      title="Keep this unrelated assignment"))
            if shared:
                # Mirror the production identity topology, never production content or credentials.
                org = Organisation(id=1, name="Existing demo school", slug="noor-academy-birmingham", management_demo=False)
                outsider = User(id=41, email="unrelated@example.invalid", full_name="Unrelated test user", password_hash=pw_hash)
                tp = TutorProfile(id=25, user_id=37, display_name="Existing tutor", slug="legacy-tutor")
                pkg = SubscriptionPackage(code="fixture-school", name="Pre-existing school access",
                                          options_json='["school_app","online_classes"]', price_gbp=0)
                db.add_all([org, outsider, tp, pkg])
                await db.flush()
                for uid, role in [(39, "teacher"), (39, "parent"), (40, "student"), (41, "parent")]:
                    db.add(Membership(user_id=uid, organisation_id=1, role=MembershipRole(role)))
                db.add(SchoolSubscription(organisation_id=1, package_id=pkg.id, status="Active", amount_gbp=0))
                pupil = StudentProfile(id=1, user_id=40, organisation_id=1, full_name="Existing pupil",
                                       guardian_email=outsider.email, notes="Preserve me")
                original_class = ClassGroup(organisation_id=1, name="Existing class")
                year = AcademicYear(organisation_id=1, code="2026", label="Current", is_current=True)
                unrelated_offering = TutorOffering(tutor_profile_id=25, title="Other tutor course", price_gbp=0)
                db.add_all([pupil, original_class, year, unrelated_offering])
                await db.flush()
                term = AcademicSemester(academic_year_id=year.id, name="Current term")
                other_session = LiveClassSession(tutor_profile_id=25, offering_id=unrelated_offering.id,
                                                title="Other course room", room_name="other-course", status="scheduled",
                                                scheduled_start=datetime.now(timezone.utc))
                db.add_all([term, other_session, Enrollment(class_group_id=original_class.id, student_id=1),
                            TutorBooking(offering_id=unrelated_offering.id, parent_user_id=41, parent_email=outsider.email,
                                         student_name="Other pupil", status="Confirmed")])
                await db.flush()
                db.add(ReportComment(organisation_id=1, student_id=1, semester_id=term.id, comment="Existing official comment"))
                other_sid = other_session.id

        before = snapshot()
        assert "does not match" in cli("--apply", target="wrong target", success=False)
        assert cli()["mode"] == "preflight (no writes)" and snapshot() == before

        async def rejected(values, reason):
            # Roll back BOTH the injected collision and any side effects of seed().
            async with Session() as db:
                db.add_all(values)
                await db.flush()
                try:
                    await seed(db, now=datetime.now(timezone.utc), apply=True, school_id=1 if shared else None)
                except ScopeError as error:
                    assert reason in str(error), str(error)
                else:
                    raise AssertionError(f"Expected refusal: {reason}")
                await db.rollback()
            assert snapshot() == before

        await rejected([Membership(user_id=accounts["tutor"].id, organisation_id=unrelated_id, role=MembershipRole.teacher)],
                       "school membership wins")
        await rejected([Membership(user_id=accounts["teacher"].id, organisation_id=unrelated_id, role=MembershipRole.teacher)],
                       "school membership wins")
        await rejected([StudentProfile(user_id=accounts["student"].id, organisation_id=unrelated_id, full_name="Keep me")],
                       "active linked profile" if shared else "different linked profile")
        if not shared:
            await rejected([Organisation(name="Not the demo org", slug=SCOPE)], "slug/ledger mismatch")
        # A late collision (after static fixtures were flushed) must still roll back everything.
        await rejected([LiveClassSession(room_name=f"{SCOPE}-school-{datetime.now(timezone.utc).date()}",
                                         title="Existing room", organisation_id=unrelated_id)], "different owner")

        first = cli("--apply")
        assert first["static"] == "new" and first["warnings"]
        ids = first["ids"]
        school, tutor_a, tutor_b = [x["id"] for x in first["occurrences"]]
        assert len({school, tutor_a, tutor_b}) == 3
        after = snapshot()
        changed = {table for table in after if after[table] != before[table]}
        expected = {
            "academic_semesters", "academic_years", "class_groups", "enrollments",
            "homework_assignments", "homework_submissions", "live_class_sessions", "memberships",
            "organisations", "platform_settings", "progress_entries", "safeguarding_cases",
            "school_grade_assessments", "school_grade_marks", "school_report_comments",
            "school_timetable_slots", "student_profiles", "tutor_assignments", "tutor_booking_members",
            "tutor_bookings", "tutor_offerings", "tutor_profiles",
        }
        if shared:
            expected -= {"academic_semesters", "academic_years", "memberships", "organisations", "school_grade_assessments",
                         "school_grade_marks", "school_report_comments", "student_profiles", "tutor_profiles"}
            assert (ids["org"], ids["student"], ids["tutor"]) == (1, 1, 25)
        assert changed == expected, changed
        for table in changed:
            assert set(before[table]) <= set(after[table]), f"Pre-existing {table} rows were modified"

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1") as client:
            headers = {}

            async def call(role, method, url, code=200, **kw):
                res = await client.request(method, url, headers=headers.get(role, {}), **kw)
                assert res.status_code == code, (role, method, url, res.status_code, res.text[:250])
                return res.json()

            async def role_reads():
                for role, email in EMAILS.items():
                    login = await call(None, "POST", "auth/login", json={"email": email, "password": password})
                    headers[role] = {"Authorization": f"Bearer {login['access_token']}"}
                    me = await call(role, "GET", "auth/me")
                    assert me["email"] == email
                    assert me["teacher_kind"] == {"teacher": "school", "tutor": "private", "student": None}[role]
                    assert me["account_conflict"] is (role == "teacher")
                    if role == "student":
                        assert any(m["role"] == "student" and m["organisation_id"] == ids["org"] for m in me["memberships"])
                school_groups = await call("teacher", "GET", "modules/academic/classes")
                assert [g["id"] for g in school_groups] == [ids["group"]] and school_groups[0]["teacher_user_id"] == ids["teacher_user"]
                roster = await call("teacher", "GET", f"modules/academic/classes/{ids['group']}/roster")
                assert [s["student_id"] for s in roster] == [ids["student"]]
                staff_slots = (await call("teacher", "GET", "modules/school_tools/timetable"))["slots"]
                pupil_slots = (await call("student", "GET", "modules/school_tools/parent/timetable"))[0]["slots"]
                assert staff_slots == pupil_slots and len(staff_slots) == 1
                assert (staff_slots[0]["class_id"], staff_slots[0]["weekday"]) == (ids["group"], 0)
                class_rows = await call("teacher", "GET", "modules/classroom/sessions")
                assert [r["id"] for r in class_rows] == [school] and class_rows[0]["delivery_mode"] == "online"
                since = datetime.now(timezone.utc) - timedelta(days=1)
                dates = {"start": since.isoformat(), "end": (since + timedelta(days=5)).isoformat()}
                for role, visible in (("tutor", {tutor_a, tutor_b}), ("teacher", {school}), ("student", {school, tutor_a, tutor_b})):
                    agenda = await call(role, "GET", "modules/learning/mobile/agenda", params={"role": role, **dates})
                    if shared and role == "tutor":
                        visible = visible | {other_sid}
                    assert {s["id"] for s in agenda["sessions"]} == visible, (role, agenda)
                    if role != "tutor":
                        assert agenda["slots"] == staff_slots
                sent = await call("teacher", "GET", "modules/learning/homework")
                mine = await call("student", "GET", "modules/learning/homework/mine")
                assert len(mine) == 2 and {a["id"] for a in mine} == {a["id"] for a in sent}
                done, = (a for a in mine if a["my_submission"])
                assert done["my_submission"]["status"] == "submitted"
                submissions = await call("teacher", "GET", f"modules/learning/homework/{done['id']}/submissions")
                assert [s["student_id"] for s in submissions] == [ids["student"]]
                assert len(await call("teacher", "GET", "modules/learning/progress")) == 2
                published, = await call("student", "GET", "modules/learning/progress/mine")
                assert published["title"] == "DEMO · Reading progress" and published["percent"] == 80
                report = await call("teacher", "GET", f"modules/school_tools/report-card?student_id={ids['student']}")
                mine_report = (await call("student", "GET", "modules/school_tools/parent/report-cards"))["report"]
                assert report == mine_report
                if shared:
                    assert report["overall_pct"] is None and report["comment"]["text"] == "Existing official comment"
                else:
                    assert report["overall_pct"] == 80 and report["comment"]["text"].startswith("Demo report")
                download = await client.get(f"modules/learning/mobile/reports/{published['id']}", headers=headers["student"])
                assert download.status_code == 200 and published["summary"] in download.text
                case, = await call("teacher", "GET", "modules/ops/safeguarding")
                assert (case["category"], case["status"], case["severity"]) == ("DEMO EXERCISE ONLY", "Closed", "Low")
                await call("student", "GET", "modules/ops/safeguarding", 403)
                await call("tutor", "GET", "modules/ops/safeguarding", 403)
                await call("teacher", "GET", "modules/ops/tutor/profile", 403)
                offering, = (o for o in await call("tutor", "GET", "modules/ops/tutor/offerings") if o["id"] == ids["offering"])
                assert (offering["id"], offering["confirmed"], offering["price_gbp"]) == (ids["offering"], 1, 0)
                wallet = await call("tutor", "GET", "modules/ops/tutor/profit")
                assert wallet["available_balance"] == wallet["estimated_total"] == 0 and not wallet["payout_requests"]
                enrollee, = (s for s in await call("tutor", "GET", "modules/ops/tutor/students") if s["parent_email"] == EMAILS["student"])
                assert enrollee["parent_email"] == EMAILS["student"] and enrollee["notes"]
                work = await call("tutor", "GET", "modules/tutor_tools/tutor-assignments")
                assert work == await call("student", "GET", "modules/tutor_tools/tutor-assignments/inbox")
                assert len(work) == 1 and work[0]["booking_id"] == ids["booking"]
                calendar = await call("tutor", "GET", "modules/classroom/tutor/calendar")
                assert {r["id"] for r in calendar["scheduled"]} == ({tutor_a, tutor_b, other_sid} if shared else {tutor_a, tutor_b})
                if shared:
                    # The unrelated offering belongs to the SAME tutor. No access via the demo booking.
                    access_other = await call("student", "GET", f"modules/classroom/access/{other_sid}")
                    assert not access_other["paid"]
                    await call("student", "POST", f"modules/classroom/sessions/{other_sid}/join", 402, json={"role": "student"})
                for sid in (school, tutor_a):
                    access = await call("student", "GET", f"modules/classroom/access/{sid}")
                    assert access["paid"] and access["can_join"] and access["demos_used"] == 0

            await role_reads()
            async with Session.begin() as db:
                (await db.get(ClassGroup, ids["group"])).name = "Edited class name"
                (await db.scalar(select(HomeworkAssignment).where(HomeworkAssignment.title.endswith("(open)")))).title = "Keep my edit"
                (await db.get(LiveClassSession, tutor_b)).title = "Edited second occurrence"
            edited = snapshot()
            second = cli("--apply")
            assert second["ids"] == ids and second["occurrences"] == first["occurrences"] and second["static"] == "preserved"
            assert snapshot() == edited, "Second seed must perform no changes, even to timestamps"
            await role_reads()
            print("PASS: seed CLI applied twice; three real logins and role-scoped reads passed after each run.")

            await call("teacher", "POST", f"modules/classroom/sessions/{school}/start")
            pupil = await call("student", "POST", f"modules/classroom/sessions/{school}/join", json={"role": "student"})
            assert pupil["token"] and pupil["access_via"] == "member"
            await call("tutor", "POST", f"modules/classroom/sessions/{tutor_a}/start")
            booked = await call("student", "POST", f"modules/classroom/sessions/{tutor_a}/join", json={"role": "student"})
            assert booked["token"] and booked["access_via"] == "paid"
            await call("student", "POST", f"modules/classroom/sessions/{tutor_b}/cancel", 404, json={"reason": "Demo exercise"})
            cancelled = await call("tutor", "POST", f"modules/classroom/sessions/{tutor_b}/cancel", json={"reason": "Demo exercise"})
            assert cancelled["status"] == "cancelled" and cancelled["notified"] == 1
            async with Session() as db:
                recipients = list(await db.scalars(select(AppNotification.user_id).where(AppNotification.kind == "class_cancelled")))
                assert recipients == [ids["student_user"]]
            with_actions = snapshot()
            assert cli("--apply")["static"] == "preserved" and snapshot() == with_actions

        async with Session.begin() as db:
            next_day = (datetime.now(timezone.utc) + timedelta(days=1)).replace(hour=12, minute=0)
            future = await seed(db, now=next_day, apply=True, school_id=1 if shared else None)
        async with Session.begin() as db:
            assert future == await seed(db, now=next_day + timedelta(minutes=1), apply=True, school_id=1 if shared else None)
            assert (await db.get(LiveClassSession, tutor_a)).status == "live"
            second_row = await db.get(LiveClassSession, tutor_b)
            assert (second_row.status, second_row.title) == ("cancelled", "Edited second occurrence")
        rolled = snapshot()
        assert {k for k in rolled if rolled[k] != with_actions[k]} == {"live_class_sessions"}
        assert len(rolled["live_class_sessions"]) == len(before["live_class_sessions"]) + 5
        assert not rolled["live_class_demo_redemptions"] and not rolled["fee_invoices"] and not rolled["direct_messages"]
        print(f"PASS ({'shared legacy school' if shared else 'isolated school'}): local signed joins, "
              "single-occurrence cancel, date rollover, unrelated data, credential preservation and scope refusals.")
    finally:
        await engine.dispose()


def worker(shared):
    # This process has a fresh interpreter; set the target BEFORE importing any app code.
    with tempfile.TemporaryDirectory(prefix="_tmp_role_seed_", dir=ROOT) as temp:
        path = Path(temp).resolve() / "isolated.sqlite3"
        os.environ.update(DATABASE_URL="sqlite+aiosqlite:///" + path.as_posix(), ENVIRONMENT="test",
                          LIVEKIT_ENABLED="true", LIVEKIT_URL="ws://127.0.0.1:7880", LIVEKIT_API_KEY="test",
                          LIVEKIT_API_SECRET="local-signing-only-" + secrets.token_hex(20),
                          JWT_SECRET=secrets.token_hex(32), PYTHONIOENCODING="utf-8")
        os.chdir(temp)  # Do not load any service .env file.
        sys.path.insert(0, str(ROOT))
        try:
            asyncio.run(exercise(path, shared))
        finally:
            os.chdir(ROOT)  # Windows cannot remove the current working directory.


if __name__ == "__main__":
    if sys.argv[1:] in (["--isolated-worker", "isolated"], ["--isolated-worker", "shared"]):
        worker(sys.argv[2] == "shared")
    else:
        test_mobile_role_demo()
