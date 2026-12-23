"""Weekly timetable, gradebook, report cards — for staff, and read-only views for parents."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import (
    AcademicSemester,
    AcademicYear,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    Enrollment,
    Membership,
    MembershipRole,
    Organisation,
    StudentProfile,
    User,
)
from app.modules.school_tools.common import (
    STAFF_ROLES,
    Ctx,
    active_enrollments,
    notify,
    parse_time,
    semesters_for_org,
    staff_ctx,
    try_email,
    users_by_email,
)
from app.modules.school_tools.models import GradeAssessment, GradeMark, ReportComment, TimetableSlot

KINDS = ("test", "homework", "project", "exam", "oral", "quran")


class SlotBody(BaseModel):
    class_id: int
    weekday: int = Field(ge=0, le=6)
    start_time: str
    end_time: str
    subject: str = Field(min_length=1, max_length=120)
    teacher_name: str | None = Field(default=None, max_length=200)
    room: str | None = Field(default=None, max_length=64)


class SlotPatch(BaseModel):
    weekday: int | None = Field(default=None, ge=0, le=6)
    start_time: str | None = None
    end_time: str | None = None
    subject: str | None = Field(default=None, min_length=1, max_length=120)
    teacher_name: str | None = Field(default=None, max_length=200)
    room: str | None = Field(default=None, max_length=64)


class CopyBody(BaseModel):
    from_class_id: int
    to_class_id: int


class AssessmentBody(BaseModel):
    class_id: int
    semester_id: int | None = None
    title: str = Field(min_length=1, max_length=200)
    subject: str = Field(min_length=1, max_length=120)
    kind: str = Field(default="test", max_length=24)
    max_score: Decimal = Field(default=Decimal("100"), gt=0, le=10000)
    assessed_on: date | None = None
    published: bool = True


class AssessmentPatch(BaseModel):
    semester_id: int | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    subject: str | None = Field(default=None, min_length=1, max_length=120)
    kind: str | None = Field(default=None, max_length=24)
    max_score: Decimal | None = Field(default=None, gt=0, le=10000)
    assessed_on: date | None = None
    published: bool | None = None


class MarkIn(BaseModel):
    student_id: int
    score: Decimal | None = None
    comment: str | None = Field(default=None, max_length=500)


class MarksBody(BaseModel):
    marks: list[MarkIn] = Field(max_length=500)


class CommentBody(BaseModel):
    student_id: int
    semester_id: int
    comment: str = Field(max_length=4000)


def _slot_out(s: TimetableSlot, class_name: str | None = None) -> dict[str, Any]:
    return {
        "id": s.id,
        "class_id": s.class_group_id,
        "class_name": class_name,
        "weekday": s.weekday,
        "start_time": s.start_time,
        "end_time": s.end_time,
        "subject": s.subject,
        "teacher_name": s.teacher_name,
        "room": s.room,
    }


def _assessment_out(a: GradeAssessment) -> dict[str, Any]:
    return {
        "id": a.id,
        "class_id": a.class_group_id,
        "semester_id": a.semester_id,
        "title": a.title,
        "subject": a.subject,
        "kind": a.kind,
        "max_score": float(a.max_score or 0),
        "assessed_on": a.assessed_on.isoformat() if a.assessed_on else None,
        "published": bool(a.published),
    }


def _pct(score: Any, max_score: Any) -> float | None:
    if score is None or not max_score:
        return None
    return round(float(score) / float(max_score) * 100, 1)


async def _class(db: AsyncSession, ctx: Ctx, class_id: int) -> ClassGroup:
    c = await db.get(ClassGroup, class_id)
    if c is None or c.organisation_id != ctx.org.id:
        raise HTTPException(status_code=404, detail="Class not found")
    ctx.require_class(c.id)
    return c


async def _overlap(db: AsyncSession, class_id: int, weekday: int, start: str, end: str, skip_id: int | None = None) -> TimetableSlot | None:
    rows = (
        await db.execute(select(TimetableSlot).where(TimetableSlot.class_group_id == class_id, TimetableSlot.weekday == weekday))
    ).scalars().all()
    for r in rows:
        if r.id != skip_id and r.start_time < end and start < r.end_time:
            return r
    return None


async def build_report(
    db: AsyncSession, org: Organisation, student: StudentProfile, semester_id: int | None, *, published_only: bool
) -> dict[str, Any]:
    semesters = await semesters_for_org(db, org.id)
    sem = next((s for s in semesters if s["id"] == semester_id), None) if semester_id else None
    if sem is None:
        sem = next((s for s in semesters if s["current"]), None) or (semesters[0] if semesters else None)
    enrolled = await active_enrollments(db, org.id)
    cls = enrolled.get(student.id)
    class_ids = [
        e.class_group_id
        for e in (await db.execute(select(Enrollment).where(Enrollment.student_id == student.id))).scalars().all()
    ]
    q = select(GradeAssessment).where(GradeAssessment.organisation_id == org.id, GradeAssessment.class_group_id.in_(class_ids or [0]))
    if sem is not None:
        q = q.where(GradeAssessment.semester_id == sem["id"])
    if published_only:
        q = q.where(GradeAssessment.published.is_(True))
    assessments = (await db.execute(q.order_by(GradeAssessment.assessed_on, GradeAssessment.id))).scalars().all()
    marks = {
        m.assessment_id: m
        for m in (
            await db.execute(
                select(GradeMark).where(GradeMark.student_id == student.id, GradeMark.assessment_id.in_([a.id for a in assessments] or [0]))
            )
        ).scalars().all()
    }
    subjects: dict[str, dict[str, Any]] = {}
    for a in assessments:
        m = marks.get(a.id)
        pct = _pct(m.score if m else None, a.max_score)
        s = subjects.setdefault(a.subject, {"subject": a.subject, "items": [], "average_pct": None})
        s["items"].append(
            {
                "id": a.id,
                "title": a.title,
                "kind": a.kind,
                "assessed_on": a.assessed_on.isoformat() if a.assessed_on else None,
                "score": float(m.score) if m and m.score is not None else None,
                "max_score": float(a.max_score or 0),
                "pct": pct,
                "comment": m.comment if m else None,
            }
        )
    for s in subjects.values():
        vals = [i["pct"] for i in s["items"] if i["pct"] is not None]
        s["average_pct"] = round(sum(vals) / len(vals), 1) if vals else None
    avgs = [s["average_pct"] for s in subjects.values() if s["average_pct"] is not None]
    attendance = {"present": 0, "absent": 0, "late": 0, "total": 0, "rate": None}
    if sem and sem["start_date"] and sem["end_date"]:
        rows = (
            await db.execute(
                select(AttendanceMark.status, func.count(AttendanceMark.id))
                .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                .where(
                    AttendanceMark.student_id == student.id,
                    AttendanceSession.session_date >= date.fromisoformat(sem["start_date"]),
                    AttendanceSession.session_date <= date.fromisoformat(sem["end_date"]),
                )
                .group_by(AttendanceMark.status)
            )
        ).all()
        for st, n in rows:
            key = (st or "").lower()
            if key in attendance:
                attendance[key] += int(n)
            attendance["total"] += int(n)
        if attendance["total"]:
            attendance["rate"] = round((attendance["present"] + attendance["late"]) / attendance["total"] * 100, 1)
    comment = None
    if sem is not None:
        rc = (
            await db.execute(select(ReportComment).where(ReportComment.student_id == student.id, ReportComment.semester_id == sem["id"]))
        ).scalar_one_or_none()
        if rc is not None:
            comment = {"text": rc.comment, "author": rc.author_name, "updated_at": rc.updated_at.isoformat() if rc.updated_at else None}
    return {
        "school": {"id": org.id, "name": org.name, "name_ar": getattr(org, "name_ar", None), "logo_url": org.logo_url, "address": org.address, "phone": org.phone, "email": org.email},
        "student": {"id": student.id, "name": student.full_name, "year_label": student.year_label, "photo_url": student.photo_url},
        "class": {"id": cls.id, "name": cls.name, "teacher_name": cls.teacher_name} if cls else None,
        "semester": sem,
        "semesters": semesters,
        "subjects": sorted(subjects.values(), key=lambda s: s["subject"].lower()),
        "overall_pct": round(sum(avgs) / len(avgs), 1) if avgs else None,
        "attendance": attendance,
        "comment": comment,
    }


async def _parent_children(db: AsyncSession, user: User) -> list[StudentProfile]:
    from app.services.family import parent_owns_student_clause

    return (
        await db.execute(
            select(StudentProfile).where(
                parent_owns_student_clause(user),
                StudentProfile.status == "Active",
            )
        )
    ).scalars().all()


def register_classes(router: APIRouter) -> None:
    # ---------- Timetable ----------
    @router.get("/timetable")
    async def timetable(
        class_id: int | None = None, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        classes = (
            await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == ctx.org.id, ClassGroup.status == "Active").order_by(ClassGroup.name))
        ).scalars().all()
        classes = [c for c in classes if ctx.can_class(c.id)]
        names = {c.id: c.name for c in classes}
        q = select(TimetableSlot).where(TimetableSlot.organisation_id == ctx.org.id)
        if class_id:
            ctx.require_class(class_id)
            q = q.where(TimetableSlot.class_group_id == class_id)
        else:
            q = q.where(TimetableSlot.class_group_id.in_(list(names) or [0]))
        slots = (await db.execute(q.order_by(TimetableSlot.weekday, TimetableSlot.start_time))).scalars().all()
        teachers = (
            await db.execute(
                select(User.full_name)
                .join(Membership, Membership.user_id == User.id)
                .where(Membership.organisation_id == ctx.org.id, Membership.role.in_([MembershipRole.teacher, MembershipRole.assistant, MembershipRole.school_admin, MembershipRole.school_manager]))
            )
        ).scalars().all()
        return {
            "can_edit": ctx.manager,
            "classes": [{"id": c.id, "name": c.name, "teacher_name": c.teacher_name, "room": c.room} for c in classes],
            "slots": [_slot_out(s, names.get(s.class_group_id)) for s in slots],
            "teachers": sorted({t for t in teachers if t}),
        }

    @router.post("/timetable", status_code=201)
    async def add_slot(body: SlotBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        ctx.require_manager()
        c = await _class(db, ctx, body.class_id)
        start, end = parse_time(body.start_time), parse_time(body.end_time)
        if end <= start:
            raise HTTPException(status_code=400, detail="End time must be after start time")
        clash = await _overlap(db, c.id, body.weekday, start, end)
        if clash:
            raise HTTPException(status_code=409, detail=f"Overlaps {clash.subject} {clash.start_time}–{clash.end_time}")
        s = TimetableSlot(
            organisation_id=ctx.org.id,
            class_group_id=c.id,
            weekday=body.weekday,
            start_time=start,
            end_time=end,
            subject=body.subject.strip(),
            teacher_name=(body.teacher_name or c.teacher_name or "").strip() or None,
            room=(body.room or c.room or "").strip() or None,
        )
        db.add(s)
        await db.commit()
        await db.refresh(s)
        return _slot_out(s, c.name)

    @router.patch("/timetable/{slot_id}")
    async def edit_slot(slot_id: int, body: SlotPatch, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        ctx.require_manager()
        s = await db.get(TimetableSlot, slot_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Slot not found")
        data = body.model_dump(exclude_unset=True)
        if "weekday" in data and data["weekday"] is not None:
            s.weekday = data["weekday"]
        if data.get("start_time"):
            s.start_time = parse_time(data["start_time"])
        if data.get("end_time"):
            s.end_time = parse_time(data["end_time"])
        if s.end_time <= s.start_time:
            raise HTTPException(status_code=400, detail="End time must be after start time")
        clash = await _overlap(db, s.class_group_id, s.weekday, s.start_time, s.end_time, skip_id=s.id)
        if clash:
            raise HTTPException(status_code=409, detail=f"Overlaps {clash.subject} {clash.start_time}–{clash.end_time}")
        if data.get("subject"):
            s.subject = data["subject"].strip()
        if "teacher_name" in data:
            s.teacher_name = (data["teacher_name"] or "").strip() or None
        if "room" in data:
            s.room = (data["room"] or "").strip() or None
        await db.commit()
        return _slot_out(s)

    @router.delete("/timetable/{slot_id}")
    async def delete_slot(slot_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        ctx.require_manager()
        s = await db.get(TimetableSlot, slot_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Slot not found")
        await db.delete(s)
        await db.commit()
        return {"ok": True}

    @router.post("/timetable/copy")
    async def copy_timetable(body: CopyBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        ctx.require_manager()
        src = await _class(db, ctx, body.from_class_id)
        dst = await _class(db, ctx, body.to_class_id)
        if src.id == dst.id:
            raise HTTPException(status_code=400, detail="Choose a different class")
        await db.execute(delete(TimetableSlot).where(TimetableSlot.class_group_id == dst.id))
        rows = (await db.execute(select(TimetableSlot).where(TimetableSlot.class_group_id == src.id))).scalars().all()
        for r in rows:
            db.add(
                TimetableSlot(
                    organisation_id=ctx.org.id,
                    class_group_id=dst.id,
                    weekday=r.weekday,
                    start_time=r.start_time,
                    end_time=r.end_time,
                    subject=r.subject,
                    teacher_name=dst.teacher_name or r.teacher_name,
                    room=dst.room or r.room,
                )
            )
        await db.commit()
        return {"ok": True, "copied": len(rows)}

    # ---------- Gradebook ----------
    @router.get("/gradebook")
    async def gradebook(
        class_id: int | None = None,
        semester_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        classes = (
            await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == ctx.org.id, ClassGroup.status == "Active").order_by(ClassGroup.name))
        ).scalars().all()
        classes = [c for c in classes if ctx.can_class(c.id)]
        semesters = await semesters_for_org(db, ctx.org.id)
        base = {
            "classes": [{"id": c.id, "name": c.name, "teacher_name": c.teacher_name} for c in classes],
            "semesters": semesters,
            "kinds": list(KINDS),
        }
        if not class_id:
            return {**base, "class": None, "students": [], "assessments": [], "marks": {}}
        c = await _class(db, ctx, class_id)
        sem_id = semester_id or next((s["id"] for s in semesters if s["current"]), None)
        students = (
            await db.execute(
                select(StudentProfile)
                .join(Enrollment, Enrollment.student_id == StudentProfile.id)
                .where(Enrollment.class_group_id == c.id, Enrollment.status == "Active", StudentProfile.status == "Active")
                .order_by(StudentProfile.full_name)
            )
        ).scalars().all()
        q = select(GradeAssessment).where(GradeAssessment.class_group_id == c.id)
        if sem_id:
            q = q.where(GradeAssessment.semester_id == sem_id)
        assessments = (await db.execute(q.order_by(GradeAssessment.assessed_on, GradeAssessment.id))).scalars().all()
        marks: dict[str, dict[str, Any]] = {}
        if assessments:
            for m in (
                await db.execute(select(GradeMark).where(GradeMark.assessment_id.in_([a.id for a in assessments])))
            ).scalars().all():
                marks.setdefault(str(m.assessment_id), {})[str(m.student_id)] = {
                    "score": float(m.score) if m.score is not None else None,
                    "comment": m.comment,
                }
        amap = {a.id: a for a in assessments}
        averages: dict[str, float | None] = {}
        for s in students:
            vals = []
            for aid, by_s in marks.items():
                mk = by_s.get(str(s.id))
                a = amap.get(int(aid))
                if mk and a is not None:
                    p = _pct(mk["score"], a.max_score)
                    if p is not None:
                        vals.append(p)
            averages[str(s.id)] = round(sum(vals) / len(vals), 1) if vals else None
        return {
            **base,
            "class": {"id": c.id, "name": c.name, "teacher_name": c.teacher_name},
            "semester_id": sem_id,
            "students": [{"id": s.id, "name": s.full_name, "photo_url": s.photo_url} for s in students],
            "assessments": [_assessment_out(a) for a in assessments],
            "marks": marks,
            "averages": averages,
        }

    async def _assessment(db: AsyncSession, ctx: Ctx, assessment_id: int) -> GradeAssessment:
        a = await db.get(GradeAssessment, assessment_id)
        if a is None or a.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Assessment not found")
        ctx.require_class(a.class_group_id)
        return a

    @router.post("/assessments", status_code=201)
    async def add_assessment(body: AssessmentBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        c = await _class(db, ctx, body.class_id)
        a = GradeAssessment(
            organisation_id=ctx.org.id,
            class_group_id=c.id,
            semester_id=body.semester_id,
            title=body.title.strip(),
            subject=body.subject.strip(),
            kind=body.kind if body.kind in KINDS else "test",
            max_score=body.max_score,
            assessed_on=body.assessed_on or date.today(),
            published=body.published,
            created_by_user_id=user.id,
        )
        db.add(a)
        await db.commit()
        await db.refresh(a)
        return _assessment_out(a)

    @router.patch("/assessments/{assessment_id}")
    async def edit_assessment(
        assessment_id: int, body: AssessmentPatch, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        a = await _assessment(db, ctx, assessment_id)
        data = body.model_dump(exclude_unset=True)
        for key in ("semester_id", "assessed_on", "published", "max_score"):
            if key in data and data[key] is not None:
                setattr(a, key, data[key])
        if data.get("title"):
            a.title = data["title"].strip()
        if data.get("subject"):
            a.subject = data["subject"].strip()
        if data.get("kind"):
            a.kind = data["kind"] if data["kind"] in KINDS else a.kind
        await db.commit()
        return _assessment_out(a)

    @router.delete("/assessments/{assessment_id}")
    async def delete_assessment(assessment_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        a = await _assessment(db, ctx, assessment_id)
        await db.execute(delete(GradeMark).where(GradeMark.assessment_id == a.id))
        await db.delete(a)
        await db.commit()
        return {"ok": True}

    @router.put("/assessments/{assessment_id}/marks")
    async def save_marks(
        assessment_id: int, body: MarksBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        a = await _assessment(db, ctx, assessment_id)
        allowed = set(
            (
                await db.execute(
                    select(Enrollment.student_id).where(Enrollment.class_group_id == a.class_group_id)
                )
            ).scalars().all()
        )
        existing = {
            m.student_id: m
            for m in (await db.execute(select(GradeMark).where(GradeMark.assessment_id == a.id))).scalars().all()
        }
        saved = 0
        for mk in body.marks:
            if mk.student_id not in allowed:
                continue
            if mk.score is not None and (mk.score < 0 or mk.score > a.max_score):
                raise HTTPException(status_code=400, detail=f"Scores must be between 0 and {float(a.max_score):g}")
            row = existing.get(mk.student_id)
            if row is None:
                if mk.score is None and not mk.comment:
                    continue
                row = GradeMark(assessment_id=a.id, student_id=mk.student_id)
                db.add(row)
            row.score = mk.score
            row.comment = (mk.comment or "").strip() or None
            saved += 1
        await db.commit()
        return {"ok": True, "saved": saved}

    # ---------- Report cards ----------
    @router.get("/report-card")
    async def report_card(
        student_id: int = Query(...),
        semester_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        s = await db.get(StudentProfile, student_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Student not found")
        if ctx.class_ids is not None:
            mine = set(
                (await db.execute(select(Enrollment.class_group_id).where(Enrollment.student_id == s.id))).scalars().all()
            )
            if not mine & ctx.class_ids:
                raise HTTPException(status_code=403, detail="This student is not in your classes")
        return await build_report(db, ctx.org, s, semester_id, published_only=False)

    @router.get("/report-card/pdf")
    async def report_card_pdf(
        student_id: int = Query(...),
        semester_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ):
        import pymupdf
        from fastapi.responses import Response

        ctx = await staff_ctx(db, user, module="classes")
        s = await db.get(StudentProfile, student_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Student not found")
        report = await build_report(db, ctx.org, s, semester_id, published_only=False)
        doc = pymupdf.open()
        page = doc.new_page()
        y = 48
        page.insert_text((48, y), str(report["school"]["name"]), fontsize=16)
        y += 24
        page.insert_text((48, y), f"Report card — {report['student']['name']}", fontsize=13)
        y += 20
        if report.get("class"):
            page.insert_text((48, y), f"Class: {report['class']['name']}", fontsize=11)
            y += 16
        if report.get("semester"):
            page.insert_text((48, y), f"Semester: {report['semester']['name']}", fontsize=11)
            y += 16
        overall = report.get("overall_pct")
        page.insert_text((48, y), f"Overall: {overall if overall is not None else '—'}%", fontsize=11)
        y += 22
        for subject in report.get("subjects") or []:
            page.insert_text((48, y), f"{subject['subject']}: {subject.get('average_pct') if subject.get('average_pct') is not None else '—'}%", fontsize=11)
            y += 16
            if y > 760:
                page = doc.new_page()
                y = 48
        comment = (report.get("comment") or {}).get("text")
        if comment:
            y += 10
            page.insert_text((48, y), f"Comment: {comment[:180]}", fontsize=10)
        pdf = doc.tobytes()
        doc.close()
        return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="report-{student_id}.pdf"'})

    @router.put("/report-card/comment")
    async def report_comment(body: CommentBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="classes")
        s = await db.get(StudentProfile, body.student_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Student not found")
        row = (
            await db.execute(select(ReportComment).where(ReportComment.student_id == s.id, ReportComment.semester_id == body.semester_id))
        ).scalar_one_or_none()
        if row is None:
            row = ReportComment(organisation_id=ctx.org.id, student_id=s.id, semester_id=body.semester_id, comment="")
            db.add(row)
        row.comment = body.comment.strip()
        row.author_name = user.full_name
        await db.commit()
        return {"ok": True}

    @router.post("/report-card/notify")
    async def report_notify(
        class_id: int, semester_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        """Publish class/semester marks and tell parents report cards are ready."""
        from app.modules.school_tools.models import GradeAssessment

        ctx = await staff_ctx(db, user, module="classes")
        c = await _class(db, ctx, class_id)
        sem = await db.get(AcademicSemester, semester_id)
        # Publish assessments for this class + semester so parents can open them.
        assessments = (
            await db.execute(
                select(GradeAssessment).where(
                    GradeAssessment.class_group_id == c.id,
                    GradeAssessment.semester_id == semester_id,
                )
            )
        ).scalars().all()
        published = 0
        for a in assessments:
            if not a.published:
                a.published = True
                published += 1
        students = (
            await db.execute(
                select(StudentProfile)
                .join(Enrollment, Enrollment.student_id == StudentProfile.id)
                .where(Enrollment.class_group_id == c.id, Enrollment.status == "Active")
            )
        ).scalars().all()
        accounts = await users_by_email(db, {(s.guardian_email or "").lower() for s in students})
        n = 0
        emailed = 0
        label = f"{c.name} · {sem.name if sem else ''}"
        for s in students:
            u = accounts.get((s.guardian_email or "").lower())
            if u:
                notify(
                    db,
                    u.id,
                    title=f"Report card ready — {s.full_name}",
                    body=label,
                    kind="report_card",
                )
                n += 1
                if try_email(
                    u.email,
                    f"Report card ready — {s.full_name}",
                    f"A report card for {s.full_name} is ready on Madrasti ({label}). Sign in to view grades.",
                ):
                    emailed += 1
            elif (s.guardian_email or "").strip():
                if try_email(
                    s.guardian_email.strip(),
                    f"Report card ready — {s.full_name}",
                    f"A report card for {s.full_name} is ready on Madrasti ({label}). Create or sign in to your parent account to view it.",
                ):
                    emailed += 1
        await db.commit()
        return {"ok": True, "notified": n, "emailed": emailed, "published": published}

    # ---------- Parent views ----------
    @router.get("/parent/timetable")
    async def parent_timetable(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
        kids = await _parent_children(db, user)
        out = []
        for s in kids:
            org = await db.get(Organisation, s.organisation_id)
            rows = (
                await db.execute(
                    select(Enrollment, ClassGroup)
                    .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
                    .where(Enrollment.student_id == s.id, Enrollment.status == "Active")
                )
            ).all()
            classes = [c for _, c in rows]
            slots = (
                await db.execute(
                    select(TimetableSlot)
                    .where(TimetableSlot.class_group_id.in_([c.id for c in classes] or [0]))
                    .order_by(TimetableSlot.weekday, TimetableSlot.start_time)
                )
            ).scalars().all()
            names = {c.id: c.name for c in classes}
            out.append(
                {
                    "student": {"id": s.id, "name": s.full_name, "photo_url": s.photo_url},
                    "school": {"id": org.id, "name": org.name, "name_ar": getattr(org, "name_ar", None)} if org else None,
                    "classes": [{"id": c.id, "name": c.name, "teacher_name": c.teacher_name, "room": c.room} for c in classes],
                    "slots": [_slot_out(x, names.get(x.class_group_id)) for x in slots],
                }
            )
        return out

    @router.get("/parent/report-cards")
    async def parent_reports(
        student_id: int | None = None,
        semester_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        kids = await _parent_children(db, user)
        children = [{"id": s.id, "name": s.full_name, "organisation_id": s.organisation_id} for s in kids]
        if not kids:
            return {"children": [], "report": None}
        s = next((k for k in kids if k.id == student_id), None) if student_id else kids[0]
        if s is None:
            raise HTTPException(status_code=404, detail="Child not found")
        org = await db.get(Organisation, s.organisation_id)
        report = await build_report(db, org, s, semester_id, published_only=True)
        return {"children": children, "report": report}
