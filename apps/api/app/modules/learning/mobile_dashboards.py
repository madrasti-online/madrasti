"""Account-scoped data for the mobile calendar, class roster, messages and downloads."""
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import (
    AcademicYear, AttendanceMark, AttendanceSession, ClassGroup, DirectMessage, Enrollment, HomeworkAssignment, HomeworkSubmission,
    LiveClassSession, ProgressEntry, SafeguardingCase, SchoolHoliday, StudentProfile, TutorBooking, TutorProfile, User,
)
from app.modules.school_tools.classes import _slot_out
from app.modules.school_tools.common import staff_ctx
from app.modules.school_tools.models import TimetableSlot
from app.services.school_session_access import active_roster, pupil_or_guardian, school_attendee_scope, school_host_scope
from app.services.tutor_session_access import booked_session_scope, confirmed_booking_access

router = APIRouter(prefix="/mobile")
Role = Literal["teacher", "student", "parent", "tutor"]


async def _scope(db: AsyncSession, user: User, role: Role, child_id: int | None):
    S = LiveClassSession
    classes = select(ClassGroup).where(ClassGroup.status == "Active")
    if role == "tutor":
        owned = select(TutorProfile.id).where(TutorProfile.user_id == user.id)
        return [], and_(S.organisation_id.is_(None), S.tutor_profile_id.in_(owned)), None
    if role == "teacher":
        ctx = await staff_ctx(db, user)
        classes = classes.where(ClassGroup.organisation_id == ctx.org.id)
        if ctx.class_ids is not None:
            classes = classes.where(ClassGroup.id.in_(ctx.class_ids))
        groups = list((await db.scalars(classes.order_by(ClassGroup.name))).all())
        visible = and_(S.organisation_id == ctx.org.id, school_host_scope(user))
        return groups, visible, None
    profiles = select(StudentProfile).where(pupil_or_guardian(user, role), StudentProfile.status == "Active")
    if child_id is not None:
        profiles = profiles.where(StudentProfile.id == child_id)
    kids = (await db.scalars(profiles)).all()
    if child_id is not None and not kids:
        raise HTTPException(404, "Student not found")
    groups = list((await db.scalars(classes.join(Enrollment).join(StudentProfile).where(
        Enrollment.student_id.in_([s.id for s in kids]), Enrollment.status == "Active",
        ClassGroup.organisation_id == StudentProfile.organisation_id,
    ).distinct().order_by(ClassGroup.name))).all())
    selected_child = kids[0] if child_id is not None else None
    return groups, or_(
        school_attendee_scope(user, role=role, child=selected_child),
        and_(S.organisation_id.is_(None), booked_session_scope(user, child=selected_child)),
    ), selected_child


def _when(value):
    if value is None:
        return None
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def _session(row):
    return {"id": row.id, "class_group_id": row.class_group_id, "offering_id": row.offering_id, "title": row.title,
            "host_name": row.host_name, "status": row.status, "delivery_mode": row.delivery_mode,
            "scheduled_start": _when(row.scheduled_start), "started_at": _when(row.started_at)}


@router.get("/agenda")
async def agenda(role: Role, start: datetime, end: datetime, child_id: int | None = None,
                 db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if not start.tzinfo or not end.tzinfo or not timedelta(0) < end - start <= timedelta(days=32):
        raise HTTPException(400, "Provide a dated window of at most 32 days with timezone offsets")
    groups, visible, selected_child = await _scope(db, user, role, child_id)
    names = {c.id: c.name for c in groups}
    slots = (await db.scalars(select(TimetableSlot).where(TimetableSlot.class_group_id.in_(names.keys()))
                              .order_by(TimetableSlot.start_time))).all()
    S = LiveClassSession
    when = func.coalesce(S.scheduled_start, S.started_at)
    sessions = (await db.scalars(select(S).where(visible, or_(
        and_(when >= start.astimezone(timezone.utc), when < end.astimezone(timezone.utc)), S.status == "live",
    )).order_by(when, S.id))).all()
    attendance_percent = None
    if role == "student":
        counts = dict((await db.execute(select(AttendanceMark.status, func.count()).join(
            StudentProfile, StudentProfile.id == AttendanceMark.student_id,
        ).where(StudentProfile.user_id == user.id).group_by(AttendanceMark.status))).all())
        total = sum(counts.values())
        if total:
            attendance_percent = round(100 * (counts.get("present", 0) + counts.get("late", 0)) / total)
    year_ids = {c.academic_year_id for c in groups if c.academic_year_id}
    years = {y.id: y for y in (await db.scalars(select(AcademicYear).where(AcademicYear.id.in_(year_ids)))).all()} if year_ids else {}
    holidays = (await db.scalars(select(SchoolHoliday).where(SchoolHoliday.academic_year_id.in_(year_ids),
                SchoolHoliday.start_date <= end.date() + timedelta(days=1),
                SchoolHoliday.end_date >= start.date() - timedelta(days=1)))).all() if year_ids else []
    def class_row(c):
        y = years.get(c.academic_year_id)
        starts = [v for v in (c.start_date, y.start_date if y else None) if v]
        ends = [v for v in (c.end_date, y.end_date if y else None) if v]
        return {"id": c.id, "name": c.name, "room": c.room, "teacher_name": c.teacher_name,
                "status": c.status, "year_label": c.year_label, "start_date": max(starts) if starts else None,
                "end_date": min(ends) if ends else None, "breaks": [[h.start_date, h.end_date] for h in holidays
                if h.academic_year_id == c.academic_year_id and h.organisation_id == c.organisation_id]}
    booking_offerings = {}
    if role == "parent":
        # Parent booking rows have display titles, which are neither unique nor guaranteed
        # to match the room title. Match a child's selected course by its persisted ID.
        mine = select(TutorBooking.id, TutorBooking.offering_id).where(confirmed_booking_access(user, child=selected_child))
        booking_offerings = dict((await db.execute(mine)).all())
    return {"classes": [class_row(c) for c in groups], "booking_offerings": booking_offerings,
            "slots": [_slot_out(slot, names.get(slot.class_group_id)) for slot in slots],
            "sessions": [_session(s) for s in sessions], "attendance_percent": attendance_percent}


@router.get("/recordings")
async def recordings(role: Role, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    _, visible, _ = await _scope(db, user, role, None)
    S = LiveClassSession
    rows = (await db.scalars(select(S).where(visible, S.status == "ended", S.recording_url.is_not(None),
                                              S.recording_url != "").order_by(S.ended_at.desc(), S.id.desc()))).all()
    return [{**_session(s), "recording_url": s.recording_url} for s in rows]


@router.get("/messages")
async def messages(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    rows = (await db.execute(select(DirectMessage, User).join(User, User.id == DirectMessage.sender_user_id)
                             .where(or_(DirectMessage.sender_user_id == user.id,
                                        func.lower(DirectMessage.recipient_email) == user.email.lower()))
                             .order_by(DirectMessage.created_at.desc(), DirectMessage.id.desc()))).all()
    return [{"id": m.id, "mine": m.sender_user_id == user.id, "subject": m.subject, "body": m.body,
             "peer_email": m.recipient_email if m.sender_user_id == user.id else sender.email,
             "peer_name": m.recipient_email if m.sender_user_id == user.id else sender.full_name,
             "created_at": _when(m.created_at)} for m, sender in rows]


@router.get("/reports/{report_id}")
async def report_download(report_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    row = (await db.execute(select(ProgressEntry, StudentProfile).join(
        StudentProfile, StudentProfile.id == ProgressEntry.student_id,
    ).where(ProgressEntry.id == report_id, ProgressEntry.published.is_(True), or_(
        StudentProfile.user_id == user.id, func.lower(StudentProfile.guardian_email) == user.email.lower(),
    )))).one_or_none()
    if not row:
        raise HTTPException(404, "Published report not found")
    entry, student = row
    text = "\n".join(x for x in ["Madrasti · Progress report", student.full_name, entry.title,
                                  entry.created_at.date().isoformat() if entry.created_at else None,
                                  entry.summary, entry.score_label,
                                  f"{entry.percent}%" if entry.percent is not None else None] if x)
    return Response(text + "\n", media_type="text/plain", headers={
        "Content-Disposition": f'attachment; filename="progress-{report_id}.txt"', "Cache-Control": "private, no-store",
    })


@router.get("/roster/{class_id}")
async def roster(class_id: int, on: date | None = None,
                 db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    ctx = await staff_ctx(db, user)
    ctx.require_class(class_id)
    rows = (await db.scalars(active_roster(ctx.org.id, class_id).order_by(StudentProfile.full_name))).all()
    marks = dict((await db.execute(select(AttendanceMark.student_id, AttendanceMark.status).join(
        AttendanceSession, AttendanceSession.id == AttendanceMark.session_id,
    ).where(AttendanceSession.class_group_id == class_id, AttendanceSession.session_date == on))).all()) if on else {}
    return [{"student_id": s.id, "full_name": s.full_name, "guardian_name": s.guardian_name,
             "guardian_email": s.guardian_email, "year_label": s.year_label, "status": s.status,
             "attendance_mark": marks.get(s.id)} for s in rows]


async def _enrolled_student(db, ctx, class_id, student_id):
    ctx.require_class(class_id)
    student = await db.scalar(active_roster(ctx.org.id, class_id).where(StudentProfile.id == student_id))
    if student is None:
        raise HTTPException(404, "Enrolled student not found")
    return student


@router.get("/roster/{class_id}/{student_id}")
async def student_details(class_id: int, student_id: int, db: AsyncSession = Depends(get_db),
                          user: User = Depends(get_current_user)):
    ctx = await staff_ctx(db, user)
    await _enrolled_student(db, ctx, class_id, student_id)
    attendance = dict((await db.execute(select(AttendanceMark.status, func.count()).join(AttendanceSession)
                       .where(AttendanceSession.class_group_id == class_id, AttendanceMark.student_id == student_id)
                       .group_by(AttendanceMark.status))).all())
    notes = (await db.scalars(select(ProgressEntry).where(ProgressEntry.class_group_id == class_id,
             ProgressEntry.student_id == student_id, ProgressEntry.organisation_id == ctx.org.id)
             .order_by(ProgressEntry.created_at.desc(), ProgressEntry.id.desc()))).all()
    submissions = (await db.execute(select(HomeworkAssignment.title, HomeworkSubmission.status)
                   .join(HomeworkSubmission, HomeworkSubmission.assignment_id == HomeworkAssignment.id)
                   .where(HomeworkAssignment.class_group_id == class_id, HomeworkSubmission.student_id == student_id)
                   .order_by(HomeworkSubmission.submitted_at.desc()))).all()
    return {"attendance": attendance, "notes": [{"id": n.id, "title": n.title, "summary": n.summary,
            "published": n.published, "created_at": _when(n.created_at)} for n in notes],
            "submissions": [{"title": t, "status": s} for t, s in submissions]}


class Observation(BaseModel):
    kind: Literal["note", "safeguarding"]
    title: str = Field(min_length=1, max_length=120)
    details: str = Field(min_length=1, max_length=4000)
    share: bool = False


@router.post("/roster/{class_id}/{student_id}/observations", status_code=201)
async def observe(class_id: int, student_id: int, body: Observation,
                  db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)):
    if not body.details.strip() or not body.title.strip():
        raise HTTPException(422, "Enter a title and details")
    if body.kind == "safeguarding":
        from app.services import safeguarding as sg

        try:
            ctx = await staff_ctx(db, user)
        except HTTPException:
            ctx = None
        student = None
        org_id = None
        if ctx:
            student = await _enrolled_student(db, ctx, class_id, student_id)
            org_id = ctx.org.id
        else:
            from app.models import Membership, MembershipRole

            mem = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == user.id,
                        Membership.role.in_(
                            [
                                MembershipRole.teacher,
                                MembershipRole.school_admin,
                                MembershipRole.school_manager,
                                MembershipRole.assistant,
                            ]
                        ),
                    )
                )
            ).scalars().first()
            if not mem:
                raise HTTPException(403, "School staff only")
            org_id = mem.organisation_id
            student = await db.get(StudentProfile, student_id)
            if not student or student.organisation_id != org_id:
                raise HTTPException(404, "Student not found")
        case = await sg.create_report(
            db,
            user=user,
            payload={
                "category": body.title,
                "summary": body.details.strip(),
                "student_id": student.id,
                "student_name": student.full_name,
                "organisation_id": org_id,
                "class_group_id": class_id,
            },
            source="mobile_teacher",
        )
        return {"ok": True, "ref_code": case.ref_code, "id": case.id}
    ctx = await staff_ctx(db, user)
    student = await _enrolled_student(db, ctx, class_id, student_id)
    entry = ProgressEntry(organisation_id=ctx.org.id, class_group_id=class_id, student_id=student.id,
                          title=body.title, summary=body.details.strip(), published=body.share, created_by_user_id=user.id)
    db.add(entry)
    if body.share:
        from app.models.learning import AppNotification

        title = "Progress update"
        if student.user_id:
            db.add(
                AppNotification(
                    user_id=student.user_id,
                    title=title,
                    body=body.title[:200],
                    kind="progress",
                    read=False,
                )
            )
        if student.guardian_email:
            parent = (
                await db.execute(select(User).where(User.email == student.guardian_email.lower()))
            ).scalar_one_or_none()
            if parent:
                db.add(
                    AppNotification(
                        user_id=parent.id,
                        title=title,
                        body=f"{student.full_name} · {body.title}"[:500],
                        kind="progress",
                        read=False,
                    )
                )
    await db.commit()
    return {"ok": True}
