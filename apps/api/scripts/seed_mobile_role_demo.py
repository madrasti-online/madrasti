"""Provision ONLY the three existing mobile demo logins. No schema or credential changes.

Run from the API runtime with its DATABASE_URL (environment or service .env):
    python scripts/seed_mobile_role_demo.py --scope mobile-role-demo-v1 --target DB_HOST:3306/DB_NAME --school-id SCHOOL_ID
Repeat with --apply to write. Without --apply this is a read-only preflight.
--school-id reuses only the specified shared school when BOTH logins already
belong to it and the student's login is linked to its active student profile.
Omit it for an isolated school when those accounts have no existing school context.
For SQLite tests --target is the absolute database filename, with forward slashes.

Static fixtures are inserted together once. The seed ledger records identities, not
editable titles. Dated labs use one room per UTC day: reruns never reset their state
or move appointments. Only dates requested by running the script are materialised.
No SMTP, push, payment provider, balance, payout, invitation or password operations.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from datetime import datetime, time, timedelta, timezone
from pathlib import Path

from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.models import (
    AcademicSemester, AcademicYear, ClassGroup, Enrollment, GlobalRole, HomeworkAssignment,
    HomeworkSubmission, LiveClassSession, Membership, MembershipRole, Organisation,
    PlatformSetting, ProgressEntry, SafeguardingCase, StudentProfile, TutorBooking,
    TutorOffering, TutorProfile, User,
)

SCOPE = "mobile-role-demo-v1"
LEDGER = "seed." + SCOPE
EMAILS = {r: f"{r}@madrasti.online" for r in ("tutor", "teacher", "student")}
STAFF = {MembershipRole.teacher, MembershipRole.school_admin, MembershipRole.school_manager,
         MembershipRole.assistant, MembershipRole.accountant}


class ScopeError(ValueError):
    """Preconditions failed; never repair or adopt someone else's data."""


def target_for(url) -> str:
    if url.drivername == "sqlite+aiosqlite":
        path = Path(url.database or "")
        if not path.is_absolute() or not path.is_file() or url.query:
            raise ScopeError("Use an existing, absolute SQLite database file")
        return path.resolve().as_posix()
    if url.drivername == "mysql+aiomysql" and url.host and url.database:
        if {"host", "port", "database", "db", "init_command", "read_default_file", "read_default_group"} & url.query.keys():
            raise ScopeError("Connection options must not override the explicit database target")
        # A Unix socket overrides host/port, so it must also be explicitly named.
        if "unix_socket" in url.query:
            return f"{url.query['unix_socket']}/{url.database}"
        return f"{url.host}:{url.port or 3306}/{url.database}"
    raise ScopeError("Expected the API's mysql+aiomysql URL or an isolated sqlite+aiosqlite file")


async def insert(db, model, **values):
    obj = model(**values)
    db.add(obj)
    await db.flush()
    return obj


async def create_static(db, teacher, learner, tutor_user, tutor, *, existing_org, existing_student):
    from app.modules.school_tools.common import current_year
    from app.modules.school_tools.models import GradeAssessment, GradeMark, ReportComment, TimetableSlot
    from app.modules.tutor_tools import TutorAssignment, TutorBookingMember

    org, student, term = existing_org, existing_student, None
    if org is None:
        org = await insert(db, Organisation, slug=SCOPE, name="DEMO · Mobile practice school",
                           is_listed=False, management_demo=True)
        for who, role in [(teacher, MembershipRole.teacher), (learner, MembershipRole.student)]:
            db.add(Membership(user_id=who.id, organisation_id=org.id, role=role))
        year = await insert(db, AcademicYear, organisation_id=org.id, code="DEMO", label="Demo year", is_current=True)
        term = await insert(db, AcademicSemester, academic_year_id=year.id, name="Demo term")
        student = await insert(db, StudentProfile, organisation_id=org.id, user_id=learner.id,
                               full_name="Demo Learner", status="Active", notes="DEMO · Practice roster only.")
    else:
        # Preserve the shared school's calendar, official grades, report comments,
        # existing enrolments and guardian/contact details. The published ProgressEntry
        # below is a real downloadable mobile report without changing an official GPA.
        year = await current_year(db, org.id)
    group = await insert(db, ClassGroup, organisation_id=org.id, academic_year_id=year.id if year else None,
                         name="DEMO · Reading group", teacher_user_id=teacher.id,
                         teacher_name=teacher.full_name, room="Online", status="Active")
    db.add(Enrollment(class_group_id=group.id, student_id=student.id, status="Active"))
    db.add(TimetableSlot(organisation_id=org.id, class_group_id=group.id, weekday=0,
                         start_time="16:00", end_time="16:30", subject="DEMO · Weekly reading",
                         teacher_name=teacher.full_name, room=group.room))
    scope = dict(organisation_id=org.id, class_group_id=group.id, created_by_user_id=teacher.id)
    for name in ("open", "submitted"):
        assignment = await insert(db, HomeworkAssignment, **scope, title=f"DEMO · Reading practice ({name})",
                                  instructions="Add a short practice reflection.", submission_type="file",
                                  audience_json=json.dumps([student.id]), status="Published")
        if name == "submitted":
            db.add(HomeworkSubmission(assignment_id=assignment.id, student_id=student.id,
                                      comment="Demo reflection: I practised reading aloud.", status="submitted"))
    db.add(ProgressEntry(**scope, student_id=student.id, title="DEMO · Reading progress",
                         summary="Sample report: the practice passage was read independently.",
                         percent=80, published=True))
    db.add(ProgressEntry(**scope, student_id=student.id, title="DEMO · Teacher observation",
                         summary="Practice note: leave time to re-read the final line.", published=False))
    if term:
        assessment = await insert(db, GradeAssessment, **scope, semester_id=term.id, title="DEMO · Reading check",
                                  subject="Reading", kind="oral", max_score=10, published=True)
        db.add(GradeMark(assessment_id=assessment.id, student_id=student.id, score=8))
        db.add(ReportComment(organisation_id=org.id, student_id=student.id, semester_id=term.id,
                             comment="Demo report: good progress in reading.", author_name=teacher.full_name))
    db.add(SafeguardingCase(organisation_id=org.id, ref_code=f"DEMO-MOB-{group.id}", student_name="DEMO exercise only",
                            category="DEMO EXERCISE ONLY", severity="Low", status="Closed",
                            summary="Fictional training exercise: practised locating the help button. "
                                    "No incident, allegation, or action required.",
                            reported_by="Demo training exercise", created_by_user_id=teacher.id))
    if tutor is None:
        tutor = await insert(db, TutorProfile, user_id=tutor_user.id, slug=SCOPE + "-tutor",
                             display_name=tutor_user.full_name, is_listed=False)
    # Draft keeps this off the public offering list, even if a legacy tutor profile is listed.
    # Bookings/roster/calendar use Confirmed + ownership, not a financial transaction.
    offering = await insert(db, TutorOffering, tutor_profile_id=tutor.id, title="DEMO · Private reading lab",
                            mode="online", status="Draft", capacity=1, price_gbp=0)
    booking = await insert(db, TutorBooking, offering_id=offering.id, parent_user_id=learner.id,
                           parent_email=learner.email, student_name=student.full_name, status="Confirmed",
                           note="DEMO · Practice booking; no charge.", assessment_notes="Demo: practice pace is comfortable.")
    db.add(TutorBookingMember(booking_id=booking.id, user_id=learner.id))
    db.add(TutorAssignment(tutor_profile_id=tutor.id, booking_id=booking.id, offering_id=offering.id,
                           kind="homework", title="DEMO · Tutor practice",
                           instructions="Read the practice passage before the next demo session."))
    ids = dict(org=org.id, group=group.id, student=student.id, tutor=tutor.id, offering=offering.id, booking=booking.id,
               teacher_user=teacher.id, student_user=learner.id, tutor_user=tutor_user.id,
               reused_school=existing_org is not None)
    db.add(PlatformSetting(key=LEDGER, value=json.dumps(ids)))
    await db.flush()
    return ids


async def seed(db: AsyncSession, *, now: datetime, apply: bool, school_id: int | None = None) -> dict:
    """Caller owns the single transaction; no helper commits or dispatches events."""
    from app.modules.tutor_tools import TutorBookingMember

    now = now.astimezone(timezone.utc)
    user_query = select(User).where(User.email.in_(EMAILS.values())).order_by(User.id)
    # Serialize fixture creation/rollover on MariaDB, including the first run with no ledger.
    users = {u.email: u for u in (await db.scalars(user_query.with_for_update() if apply else user_query)).all()}
    if users.keys() != set(EMAILS.values()) or any(not u.is_active or u.global_role != GlobalRole.user for u in users.values()):
        raise ScopeError("All three exact demo accounts must exist, be active, and not be platform administrators")
    teacher, learner, tutor_user = (users[EMAILS[r]] for r in ("teacher", "student", "tutor"))
    ledger = await db.scalar(select(PlatformSetting).where(PlatformSetting.key == LEDGER))
    ids = json.loads(ledger.value) if ledger else {}
    shared = school_id is not None
    if ledger and (bool(ids.get("reused_school")) != shared or (shared and ids["org"] != school_id)):
        raise ScopeError("Requested school does not match the existing seed ledger")
    org_id = school_id if shared else ids.get("org")
    org = await db.get(Organisation, org_id) if shared else await db.scalar(
        select(Organisation).where(Organisation.slug == SCOPE))
    if (org.id if org else None) != org_id or (ledger and not org):
        raise ScopeError("Demo slug/ledger mismatch; will not adopt, recreate, or overwrite an organisation")
    if ledger and (ids["teacher_user"], ids["student_user"], ids["tutor_user"]) != (teacher.id, learner.id, tutor_user.id):
        raise ScopeError("The accounts no longer match the original demo IDs")

    # Some unscoped school APIs choose the first staff membership and learning/my_homework
    # chooses one linked student; other APIs require scalar_one_or_none. Do not introduce
    # ambiguous access or quietly reassign a legacy membership/profile to this school.
    staff = (await db.scalars(select(Membership).where(
        Membership.user_id.in_([teacher.id, learner.id, tutor_user.id]), Membership.role.in_(STAFF)
    ))).all()
    for m in staff:
        if (m.user_id, m.organisation_id, m.role) != (teacher.id, org_id, MembershipRole.teacher):
            raise ScopeError(f"{next(u.email for u in users.values() if u.id == m.user_id)} already has "
                             f"staff role {m.role.value} in organisation {m.organisation_id}; school membership wins")
    profiles = (await db.scalars(select(StudentProfile).where(StudentProfile.user_id == learner.id))).all()
    linked = [s.id for s in profiles]
    if shared:
        if not any(m.user_id == teacher.id and m.role == MembershipRole.teacher for m in staff):
            raise ScopeError("Named teacher does not teach in the requested school")
        if (len(profiles) != 1 or profiles[0].organisation_id != org_id or profiles[0].status != "Active"
                or not await db.scalar(select(Membership.id).where(Membership.user_id == learner.id,
                    Membership.role == MembershipRole.student, Membership.organisation_id == org_id))):
            raise ScopeError("Named student must already have an active linked profile and student membership in this school")
        from app.core.management_access import online_classes_open
        if not await online_classes_open(db, org):
            raise ScopeError("Existing school does not have online class access; its entitlements will not be changed")
    if (ledger and linked != [ids["student"]]) or (not shared and not ledger and linked):
        raise ScopeError("Student login already has a different linked profile (or demo link removed); "
                         "the learning API cannot select two primary profiles")
    if await db.scalar(select(TutorProfile.id).where(TutorProfile.user_id == learner.id)):
        raise ScopeError("Student has a tutor profile; the mobile default role would be teacher")
    tutor = await db.scalar(select(TutorProfile).where(TutorProfile.user_id == tutor_user.id))
    if not tutor and await db.scalar(select(TutorProfile.id).where(TutorProfile.slug == SCOPE + "-tutor")):
        raise ScopeError("Demo tutor slug belongs to another account")
    if await db.scalar(select(StudentProfile.id).where(func.lower(StudentProfile.guardian_email) == learner.email,
                                                       StudentProfile.id.not_in(linked)).limit(1)):
        raise ScopeError("Student login is guardian of another profile; tutor roster could expose its school data")
    warnings = []
    school_active = True
    if await db.scalar(select(TutorProfile.id).where(TutorProfile.user_id == teacher.id)):
        warnings.append("Teacher has a legacy tutor profile: school membership wins, account_conflict=true. Preserved.")
    if ledger:
        members = set() if shared else set((await db.execute(select(Membership.user_id, Membership.role)
                                                             .where(Membership.organisation_id == org_id))).all())
        group = await db.get(ClassGroup, ids["group"])
        offering = await db.get(TutorOffering, ids["offering"])
        booking = await db.get(TutorBooking, ids["booking"])
        student = await db.get(StudentProfile, ids["student"])
        if ((not shared and members != {(teacher.id, MembershipRole.teacher), (learner.id, MembershipRole.student)})
                or not group or group.organisation_id != org_id or group.teacher_user_id != teacher.id
                or not student or student.organisation_id != org_id or not tutor or tutor.id != ids["tutor"]
                or not offering or offering.tutor_profile_id != tutor.id
                or not booking or booking.offering_id != offering.id or booking.parent_user_id != learner.id
                or booking.parent_email != learner.email):
            raise ScopeError("Demo ownership or audience changed; existing data left alone")
        booking_members = set(await db.scalars(select(TutorBookingMember.user_id).where(
            TutorBookingMember.booking_id == booking.id)))
        enrolled = (await db.scalars(select(Enrollment).where(Enrollment.class_group_id == group.id))).all()
        if booking_members != {learner.id} or {e.student_id for e in enrolled} != {student.id}:
            raise ScopeError("Demo booking or class roster no longer has the original single learner")
        school_active = all(x.status == "Active" for x in (group, student, enrolled[0]))
        other_booking = await db.scalar(select(TutorBooking.id).where(TutorBooking.offering_id == offering.id,
                                        TutorBooking.id != booking.id).limit(1))
        if other_booking:
            raise ScopeError("Another booking was added to the fixture offering; audience changed")
        if ((not shared and (not org.management_demo or org.is_listed))
                or offering.status == "Live" or offering.price_gbp != 0):
            raise ScopeError("Demo visibility, access, or zero-price settings changed; existing values left alone")
    result = {"scope": SCOPE, "user_ids": {role: users[email].id for role, email in EMAILS.items()},
              "existing_school": school_id, "existing_student_profile": linked[0] if linked else None,
              "existing_tutor_profile": tutor.id if tutor else None,
              "warnings": warnings, "static": "preserved" if ledger else "new"}
    if not apply:
        return {**result, "mode": "preflight (no writes)"}
    if not ledger:
        ids = await create_static(db, teacher, learner, tutor_user, tutor, existing_org=org,
                                  existing_student=profiles[0] if shared else None)
        offering = await db.get(TutorOffering, ids["offering"])
        booking = await db.get(TutorBooking, ids["booking"])
    # These are dated, individually cancellable events (not an offering cancellation).
    # A missing future occurrence can be appended without touching past/cancelled/edited rows.
    occurrences = []
    for kind, day, enabled in (
        ("school", now.date(), school_active),
        ("tutor", now.date(), booking.status == "Confirmed" and offering.status != "Archived"),
        ("tutor", now.date() + timedelta(days=1), booking.status == "Confirmed" and offering.status != "Archived"),
    ):
        if not enabled:
            continue
        school = kind == "school"
        room = f"{SCOPE}-{kind}-{day.isoformat()}"
        owner = dict(organisation_id=ids["org"] if school else None, class_group_id=ids["group"] if school else None,
                     host_user_id=teacher.id if school else tutor_user.id, tutor_profile_id=None if school else ids["tutor"],
                     offering_id=None if school else ids["offering"])
        row = await db.scalar(select(LiveClassSession).where(LiveClassSession.room_name == room))
        if row is not None and any(getattr(row, k) != v for k, v in owner.items()):
            raise ScopeError(f"Room {room} belongs to a different owner")
        if row is None:
            start = now.replace(second=0, microsecond=0) if day == now.date() else datetime.combine(day, time(16), timezone.utc)
            row = await insert(db, LiveClassSession, **owner, room_name=room, delivery_mode="online",
                               title=f"DEMO · {kind.title()} reading lab", scheduled_start=start,
                               host_name=(teacher if school else tutor_user).full_name, status="scheduled")
        occurrences.append({"id": row.id, "room": room, "status": row.status})
    return {**result, "ids": ids, "occurrences": occurrences}


async def run(args):
    from app.core.config import settings
    if "database_url" not in settings.model_fields_set:
        raise ScopeError("Configure DATABASE_URL in the service environment or API .env (no development fallback)")
    url = make_url(settings.database_url)
    if args.target != target_for(url):
        raise ScopeError("Explicit --target does not match DATABASE_URL")
    engine = create_async_engine(url, hide_parameters=True)
    try:
        async with AsyncSession(engine) as db, db.begin():
            if not args.apply and url.get_backend_name() == "mysql":
                await db.execute(text("START TRANSACTION READ ONLY"))
            result = await seed(db, now=datetime.now(timezone.utc), apply=args.apply, school_id=args.school_id)
        print(json.dumps({"target": args.target, **result}, indent=2))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scope", required=True, choices=[SCOPE])
    parser.add_argument("--target", required=True)
    parser.add_argument("--school-id", type=int, help="Reuse these exact accounts' existing shared school and profile")
    parser.add_argument("--apply", action="store_true", help="commit fixture writes; default is read-only")
    try:
        asyncio.run(run(parser.parse_args()))
    except ScopeError as error:
        sys.exit(f"Refused: {error}")
