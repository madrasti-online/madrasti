"""Tutor tools: assessment links with a reference, a real message inbox, class roster control and
an Arabic public profile. Kept in its own module so it only depends on stable models."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.base import Base
from app.db.session import get_db
from app.models import (
    AppNotification,
    DirectMessage,
    PlacementSession,
    TutorBooking,
    TutorOffering,
    TutorProfile,
    User,
)
from app.models.self_study import PlacementQuestion
from app.modules.registry import ModuleSpec, register_module
from app.services.email import send_email as dispatch_email
from app.services.email_catalog import send_template

_REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


# --------------------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------------------
class TutorAssessmentLink(Base):
    """A shareable placement-assessment link created by a tutor, identified by a reference code."""

    __tablename__ = "tutor_assessment_links"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    student_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    student_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | revoked
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorAssessmentLinkSession(Base):
    """One student attempt that came in through a tutor link."""

    __tablename__ = "tutor_assessment_link_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    link_id: Mapped[int] = mapped_column(ForeignKey("tutor_assessment_links.id"), index=True)
    placement_session_id: Mapped[int] = mapped_column(
        ForeignKey("self_study_placement_sessions.id"), unique=True, index=True
    )
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    completed_notified: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorAssignment(Base):
    """Work a freelance tutor sends to one paid student (homework, Quran, or one test lesson)."""

    __tablename__ = "tutor_assignments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("tutor_bookings.id"), index=True)
    offering_id: Mapped[int] = mapped_column(ForeignKey("tutor_offerings.id"), index=True)
    kind: Mapped[str] = mapped_column(String(16))  # homework | quran | test
    title: Mapped[str] = mapped_column(String(200))
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    link_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    due_on: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # assigned → submitted (family) → returned | acknowledged (tutor)
    status: Mapped[str] = mapped_column(String(24), default="assigned")
    submission_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    grade: Mapped[str | None] = mapped_column(String(64), nullable=True)
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorBookingInvite(Base):
    """Email + QR invite sent to a freelance student for one paid booking."""

    __tablename__ = "tutor_booking_invites"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("tutor_bookings.id"), index=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    short_code: Mapped[str] = mapped_column(String(8), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(16), default="pending")  # pending | accepted
    accepted_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorBookingMember(Base):
    """A student login linked to a paid booking after accepting an invite."""

    __tablename__ = "tutor_booking_members"
    __table_args__ = (UniqueConstraint("booking_id", "user_id", name="uq_tutor_booking_member"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("tutor_bookings.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


_INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _is_expired(when: datetime | None) -> bool:
    if when is None:
        return False
    if when.tzinfo is None:  # SQLite returns naive datetimes; stored values are UTC
        when = when.replace(tzinfo=timezone.utc)
    return when < datetime.now(timezone.utc)
_SCHOOL_STAFF_ROLES = {"school_admin", "school_manager", "teacher", "assistant", "accountant"}
_ASSIGNMENT_KINDS = {"homework": "Homework", "quran": "Quran", "test": "Test lesson"}


class InviteBody(BaseModel):
    email: str = Field(min_length=5, max_length=255)


class AcceptBody(BaseModel):
    token: str = Field(min_length=10, max_length=128)


class AssignmentBody(BaseModel):
    booking_id: int
    kind: str = Field(pattern="^(homework|quran|test)$")
    title: str = Field(min_length=2, max_length=200)
    instructions: str | None = Field(default=None, max_length=5000)
    link_url: str | None = Field(default=None, max_length=500)
    due_on: str | None = Field(default=None, max_length=32)


class SubmitAssignmentBody(BaseModel):
    submission_text: str = Field(min_length=1, max_length=8000)


class ReviewAssignmentBody(BaseModel):
    status: str = Field(pattern="^(returned|acknowledged)$")
    grade: str | None = Field(default=None, max_length=64)
    feedback: str | None = Field(default=None, max_length=5000)


class MessageConfirmation(Base):
    """A direct message whose sender asked the recipient to confirm (acknowledge) it."""

    __tablename__ = "message_confirmations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(ForeignKey("direct_messages.id"), unique=True, index=True)
    requested_by_user_id: Mapped[int] = mapped_column(Integer)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    confirmed_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    response_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# --------------------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------------------
class ConfirmBody(BaseModel):
    note: str | None = Field(default=None, max_length=1000)


class LinkCreate(BaseModel):
    student_name: str | None = Field(default=None, max_length=200)
    student_email: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=2000)


class AttachBody(BaseModel):
    code: str = Field(min_length=4, max_length=16)
    session_token: str


class ReadBody(BaseModel):
    email: str


class AddStudentBody(BaseModel):
    student_name: str = Field(min_length=2, max_length=200)
    parent_email: str = Field(min_length=5, max_length=255)
    note: str | None = None
    notify: bool = True


class RemoveStudentBody(BaseModel):
    delete: bool = False
    notify: bool = True
    reason: str | None = Field(default=None, max_length=1000)


class ProfileArBody(BaseModel):
    display_name_ar: str | None = Field(default=None, max_length=200)
    bio_ar: str | None = None
    subjects_ar: str | None = Field(default=None, max_length=500)


# --------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------
async def _tutor(db: AsyncSession, user: User) -> TutorProfile:
    tp = (await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
    if tp is None:
        raise HTTPException(status_code=403, detail="Tutor account required")
    return tp


def _new_code() -> str:
    return "TL-" + "".join(secrets.choice(_REF_ALPHABET) for _ in range(6))


async def _unique_code(db: AsyncSession) -> str:
    for _ in range(12):
        code = _new_code()
        if (
            await db.execute(select(TutorAssessmentLink.id).where(TutorAssessmentLink.code == code))
        ).scalar_one_or_none() is None:
            return code
    return "TL-" + secrets.token_hex(4).upper()


def _link_url(code: str) -> str:
    return f"{settings.hub_public_url.rstrip('/')}/self-study/assessment?tl={code}"


def _loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:  # noqa: BLE001
        return default


def _score(answers: list[dict[str, Any]]) -> dict[str, int]:
    answered = [a for a in answers if not a.get("no_answer")]
    return {
        "correct": sum(1 for a in answered if a.get("correct")),
        "answered": len(answered),
        "total": len(answers),
    }


def _session_summary(ps: PlacementSession | None, link_session: TutorAssessmentLinkSession) -> dict[str, Any]:
    if ps is None:
        return {"session_id": link_session.placement_session_id, "status": "unknown"}
    result = _loads(ps.result_json, {})
    level = result.get("recommended_starting_level") or {}
    answers = _loads(ps.answers_json, [])
    done = ps.status in ("completed", "claimed")
    return {
        "session_id": ps.id,
        "reference_code": ps.reference_code,
        "status": "completed" if done else ("in_progress" if ps.status in ("questionnaire", "assessing") else ps.status),
        "started_at": ps.created_at.isoformat() if ps.created_at else None,
        "completed": done,
        "level_en": level.get("label_en"),
        "level_ar": level.get("label_ar"),
        "score": _score(answers) if answers else None,
    }


def _conf_dict(c: "MessageConfirmation | None") -> dict[str, Any] | None:
    if c is None:
        return None
    return {
        "requires": True,
        "confirmed": c.confirmed_at is not None,
        "confirmed_at": c.confirmed_at.isoformat() if c.confirmed_at else None,
        "note": c.response_note,
    }


async def _notify_user(db: AsyncSession, user_id: int | None, *, title: str, body: str, kind: str) -> None:
    if not user_id:
        return
    db.add(AppNotification(user_id=user_id, title=title[:200], body=body[:500], kind=kind, read=False))


def _try_email(to: str | None, subject: str, body: str) -> bool:
    if not to:
        return False
    try:
        dispatch_email(to=to, subject=subject, body=body)
        return True
    except Exception:  # noqa: BLE001
        return False


async def on_assessment_completed(db: AsyncSession, ps: PlacementSession) -> None:
    """Called by the assessment module when a placement finishes. Tells the tutor, once."""
    ls = (
        await db.execute(
            select(TutorAssessmentLinkSession).where(TutorAssessmentLinkSession.placement_session_id == ps.id)
        )
    ).scalar_one_or_none()
    if ls is None or ls.completed_notified:
        return
    link = await db.get(TutorAssessmentLink, ls.link_id)
    if link is None:
        return
    tp = await db.get(TutorProfile, link.tutor_profile_id)
    if tp is None:
        return
    tutor_user = await db.get(User, tp.user_id)
    student_user = await db.get(User, ls.user_id) if ls.user_id else None
    who = link.student_name or (student_user.full_name if student_user else None) or "A student"
    ref = ps.reference_code or link.code
    title = f"Arabic level result ready — {who}"
    body = f"{who} finished the assessment (link {link.code}, result {ref}). Open Arabic level to read the answers report."
    await _notify_user(db, tp.user_id, title=title, body=body, kind="assessment_link_done")
    if tutor_user is not None:
        send_template(
            "assessment_result_ready",
            tutor_user.email,
            student_name=who,
            code=link.code,
            ref=ref,
            url=f"{settings.hub_public_url.rstrip('/')}/dashboard/arabicLevel",
        )
    ls.completed_notified = 1


# --------------------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------------------
def register(router: APIRouter) -> None:
    # ---------------- Freelance work to paid students ----------------
    def _assignment_out(a: TutorAssignment, b: TutorBooking, o: TutorOffering, tp: TutorProfile) -> dict:
        return {
            "id": a.id,
            "kind": a.kind,
            "kind_label": _ASSIGNMENT_KINDS.get(a.kind, a.kind),
            "title": a.title,
            "instructions": a.instructions,
            "link_url": a.link_url,
            "due_on": a.due_on,
            "status": getattr(a, "status", None) or "assigned",
            "submission_text": getattr(a, "submission_text", None),
            "submitted_at": a.submitted_at.isoformat() if getattr(a, "submitted_at", None) else None,
            "grade": getattr(a, "grade", None),
            "feedback": getattr(a, "feedback", None),
            "reviewed_at": a.reviewed_at.isoformat() if getattr(a, "reviewed_at", None) else None,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "student_name": b.student_name,
            "booking_id": b.id,
            "class_title": o.title,
            "tutor_name": tp.display_name,
        }

    async def _family_can_access_booking(db: AsyncSession, user: User, booking: TutorBooking) -> bool:
        if booking.status != "Confirmed":
            return False
        email = (user.email or "").lower()
        if booking.parent_user_id == user.id:
            return True
        if (booking.parent_email or "").lower() == email:
            return True
        member = (
            await db.execute(
                select(TutorBookingMember.id).where(
                    TutorBookingMember.booking_id == booking.id,
                    TutorBookingMember.user_id == user.id,
                )
            )
        ).scalar_one_or_none()
        return member is not None

    @router.post("/tutor-assignments", status_code=201)
    async def send_assignment(
        body: AssignmentBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        roles = {m.role.value for m in (user.memberships or [])}
        if roles & _SCHOOL_STAFF_ROLES:
            raise HTTPException(status_code=403, detail="School teachers send work from the school app.")
        booking = await db.get(TutorBooking, body.booking_id)
        offering = await db.get(TutorOffering, booking.offering_id) if booking else None
        if booking is None or offering is None or offering.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Student not found in your classes")
        if booking.status != "Confirmed":
            raise HTTPException(status_code=403, detail="Only paid students can receive work. Confirm the booking first.")
        if body.kind == "test":
            used = (
                await db.execute(
                    select(TutorAssignment.id).where(
                        TutorAssignment.tutor_profile_id == tp.id,
                        TutorAssignment.booking_id == booking.id,
                        TutorAssignment.kind == "test",
                    )
                )
            ).first()
            if used is not None:
                raise HTTPException(status_code=409, detail="A test lesson was already sent to this student.")
        row = TutorAssignment(
            tutor_profile_id=tp.id,
            booking_id=booking.id,
            offering_id=offering.id,
            kind=body.kind,
            title=body.title.strip(),
            instructions=(body.instructions or "").strip() or None,
            link_url=(body.link_url or "").strip() or None,
            due_on=(body.due_on or "").strip() or None,
            status="assigned",
        )
        db.add(row)
        await db.flush()
        parent_uid = booking.parent_user_id
        if parent_uid is None:
            parent_uid = (
                await db.execute(select(User.id).where(func.lower(User.email) == booking.parent_email.lower()))
            ).scalar_one_or_none()
        label = _ASSIGNMENT_KINDS[body.kind]
        await _notify_user(
            db,
            parent_uid,
            title=f"New {label}: {row.title}",
            body=f"{booking.student_name} · {offering.title}",
            kind="tutor_assignment",
        )
        await db.commit()
        return _assignment_out(row, booking, offering, tp)

    @router.get("/tutor-assignments")
    async def list_sent_assignments(
        booking_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        tp = await _tutor(db, user)
        stmt = (
            select(TutorAssignment, TutorBooking, TutorOffering, TutorProfile)
            .join(TutorBooking, TutorBooking.id == TutorAssignment.booking_id)
            .join(TutorOffering, TutorOffering.id == TutorAssignment.offering_id)
            .join(TutorProfile, TutorProfile.id == TutorAssignment.tutor_profile_id)
            .where(TutorAssignment.tutor_profile_id == tp.id)
            .order_by(TutorAssignment.created_at.desc())
            .limit(200)
        )
        if booking_id is not None:
            stmt = stmt.where(TutorAssignment.booking_id == booking_id)
        rows = (await db.execute(stmt)).all()
        return [_assignment_out(a, b, o, t) for a, b, o, t in rows]

    @router.post("/tutor-assignments/{assignment_id}/submit")
    async def submit_assignment(
        assignment_id: int,
        body: SubmitAssignmentBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        row = await db.get(TutorAssignment, assignment_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Assignment not found")
        booking = await db.get(TutorBooking, row.booking_id)
        offering = await db.get(TutorOffering, row.offering_id) if booking else None
        tp = await db.get(TutorProfile, row.tutor_profile_id) if row else None
        if booking is None or offering is None or tp is None:
            raise HTTPException(status_code=404, detail="Assignment not found")
        if not await _family_can_access_booking(db, user, booking):
            raise HTTPException(status_code=403, detail="Not allowed to submit this work")
        status_now = getattr(row, "status", None) or "assigned"
        if status_now in ("returned", "acknowledged"):
            raise HTTPException(status_code=400, detail="This work was already reviewed")
        text = body.submission_text.strip()
        if not text:
            raise HTTPException(status_code=400, detail="Write a short submission")
        row.submission_text = text
        row.submitted_at = datetime.now(timezone.utc)
        row.submitted_by_user_id = user.id
        row.status = "submitted"
        label = _ASSIGNMENT_KINDS.get(row.kind, row.kind)
        await _notify_user(
            db,
            tp.user_id,
            title=f"Submitted: {row.title}",
            body=f"{booking.student_name} · {label}",
            kind="tutor_assignment_submitted",
        )
        await db.commit()
        await db.refresh(row)
        return _assignment_out(row, booking, offering, tp)

    @router.post("/tutor-assignments/{assignment_id}/review")
    async def review_assignment(
        assignment_id: int,
        body: ReviewAssignmentBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        row = await db.get(TutorAssignment, assignment_id)
        if row is None or row.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Assignment not found")
        booking = await db.get(TutorBooking, row.booking_id)
        offering = await db.get(TutorOffering, row.offering_id) if booking else None
        if booking is None or offering is None:
            raise HTTPException(status_code=404, detail="Assignment not found")
        status_now = getattr(row, "status", None) or "assigned"
        if status_now not in ("submitted", "returned", "acknowledged"):
            raise HTTPException(status_code=400, detail="Wait for a family submission before reviewing")
        row.status = body.status
        row.grade = (body.grade or "").strip() or None
        row.feedback = (body.feedback or "").strip() or None
        row.reviewed_at = datetime.now(timezone.utc)
        parent_uid = booking.parent_user_id
        if parent_uid is None:
            parent_uid = (
                await db.execute(select(User.id).where(func.lower(User.email) == booking.parent_email.lower()))
            ).scalar_one_or_none()
        label = "Returned" if body.status == "returned" else "Acknowledged"
        await _notify_user(
            db,
            parent_uid,
            title=f"{label}: {row.title}",
            body=f"{booking.student_name} · {offering.title}"
            + (f" · {row.grade}" if row.grade else ""),
            kind="tutor_assignment_reviewed",
        )
        await db.commit()
        await db.refresh(row)
        return _assignment_out(row, booking, offering, tp)

    @router.post("/tutor-bookings/{booking_id}/invite")
    async def invite_student(
        booking_id: int,
        body: InviteBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        booking = await db.get(TutorBooking, booking_id)
        offering = await db.get(TutorOffering, booking.offering_id) if booking else None
        if booking is None or offering is None or offering.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Student not found in your classes")
        if booking.status != "Confirmed":
            raise HTTPException(status_code=403, detail="Only paid students can be invited. Confirm the booking first.")
        email = body.email.strip().lower()
        if "@" not in email or "." not in email.split("@")[-1]:
            raise HTTPException(status_code=400, detail="Enter a valid email")
        token = secrets.token_urlsafe(24)
        short = None
        for _ in range(20):
            candidate = "".join(secrets.choice(_INVITE_ALPHABET) for _ in range(6))
            clash = (
                await db.execute(select(TutorBookingInvite.id).where(TutorBookingInvite.short_code == candidate))
            ).first()
            if clash is None:
                short = candidate
                break
        if short is None:
            raise HTTPException(status_code=500, detail="Could not create invite code")
        invite = TutorBookingInvite(
            booking_id=booking.id,
            tutor_profile_id=tp.id,
            email=email,
            token=token,
            short_code=short,
            status="pending",
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(invite)
        await db.flush()
        url = f"{settings.hub_public_url.rstrip('/')}/tutor-invite/{token}"
        from urllib.parse import quote

        qr_img = f"https://api.qrserver.com/v1/create-qr-code/?size=280x280&data={quote(url, safe='')}"
        emailed = _try_email(
            email,
            f"{tp.display_name} invited you to {offering.title} on Madrasti",
            (
                f"Hello,\n\n{tp.display_name} invited {booking.student_name} to join {offering.title} on Madrasti.\n\n"
                f"Open this link or scan the QR code, then sign in (or create an account) with this email:\n{url}\n\n"
                f"QR code: {qr_img}\n\nThe link is valid for 30 days."
            ),
        )
        await db.commit()
        return {"invite_id": invite.id, "url": url, "qr_image_url": qr_img, "short_code": short, "emailed": emailed}

    @router.get("/tutor-invites/public/{token}")
    async def invite_public(token: str, db: AsyncSession = Depends(get_db)) -> dict:
        invite = (
            await db.execute(select(TutorBookingInvite).where(TutorBookingInvite.token == token))
        ).scalar_one_or_none()
        if invite is None:
            return {"valid": False, "reason": "not_found"}
        if invite.status == "accepted":
            return {"valid": False, "reason": "used"}
        if _is_expired(invite.expires_at):
            return {"valid": False, "reason": "expired"}
        booking = await db.get(TutorBooking, invite.booking_id)
        offering = await db.get(TutorOffering, booking.offering_id) if booking else None
        tp = await db.get(TutorProfile, invite.tutor_profile_id)
        return {
            "valid": True,
            "email": invite.email,
            "student_name": booking.student_name if booking else None,
            "class_title": offering.title if offering else None,
            "tutor_name": tp.display_name if tp else None,
        }

    @router.post("/tutor-invites/accept")
    async def accept_invite(
        body: AcceptBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        invite = (
            await db.execute(select(TutorBookingInvite).where(TutorBookingInvite.token == body.token))
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status == "accepted":
            raise HTTPException(status_code=409, detail="This invite was already used.")
        if _is_expired(invite.expires_at):
            raise HTTPException(status_code=410, detail="This invite has expired. Ask your tutor for a new one.")
        if (user.email or "").lower() != invite.email:
            raise HTTPException(status_code=403, detail="This invite was sent to a different email. Sign in with that email.")
        booking = await db.get(TutorBooking, invite.booking_id)
        if booking is None or booking.status != "Confirmed":
            raise HTTPException(status_code=403, detail="This booking is no longer active.")
        exists = (
            await db.execute(
                select(TutorBookingMember.id).where(
                    TutorBookingMember.booking_id == booking.id, TutorBookingMember.user_id == user.id
                )
            )
        ).first()
        if exists is None:
            db.add(TutorBookingMember(booking_id=booking.id, user_id=user.id))
        invite.status = "accepted"
        invite.accepted_user_id = user.id
        offering = await db.get(TutorOffering, booking.offering_id)
        tp = await db.get(TutorProfile, invite.tutor_profile_id)
        await _notify_user(
            db,
            tp.user_id if tp else None,
            title=f"{booking.student_name} joined the class",
            body=f"{user.full_name or user.email} accepted the invite to {offering.title if offering else 'your class'}.",
            kind="tutor_invite_accepted",
        )
        await db.commit()
        return {"ok": True, "booking_id": booking.id, "class_title": offering.title if offering else None}

    @router.get("/tutor-assignments/inbox")
    async def assignments_for_family(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        """Parent and student view: work for paid bookings linked to this parent or student account."""
        email = (user.email or "").lower()
        member_booking_ids = select(TutorBookingMember.booking_id).where(TutorBookingMember.user_id == user.id)
        stmt = (
            select(TutorAssignment, TutorBooking, TutorOffering, TutorProfile)
            .join(TutorBooking, TutorBooking.id == TutorAssignment.booking_id)
            .join(TutorOffering, TutorOffering.id == TutorAssignment.offering_id)
            .join(TutorProfile, TutorProfile.id == TutorAssignment.tutor_profile_id)
            .where(
                TutorBooking.status == "Confirmed",
                or_(
                    TutorBooking.parent_user_id == user.id,
                    func.lower(TutorBooking.parent_email) == email,
                    TutorBooking.id.in_(member_booking_ids),
                ),
            )
            .order_by(TutorAssignment.created_at.desc())
            .limit(200)
        )
        rows = (await db.execute(stmt)).all()
        return [_assignment_out(a, b, o, t) for a, b, o, t in rows]

    # ---------------- Assessment links ----------------
    @router.get("/assessment-links/public/{code}")
    async def link_public(code: str, db: AsyncSession = Depends(get_db)) -> dict:
        link = (
            await db.execute(select(TutorAssessmentLink).where(TutorAssessmentLink.code == code.strip().upper()))
        ).scalar_one_or_none()
        if link is None or link.status != "active":
            return {"valid": False}
        tp = await db.get(TutorProfile, link.tutor_profile_id)
        return {
            "valid": True,
            "code": link.code,
            "tutor_name": tp.display_name if tp else None,
            "tutor_name_ar": tp.display_name_ar if tp else None,
            "student_name": link.student_name,
        }

    @router.post("/assessment-links/attach")
    async def link_attach(
        body: AttachBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        link = (
            await db.execute(select(TutorAssessmentLink).where(TutorAssessmentLink.code == body.code.strip().upper()))
        ).scalar_one_or_none()
        if link is None or link.status != "active":
            raise HTTPException(status_code=404, detail="Link not found or no longer active")
        ps = (
            await db.execute(select(PlacementSession).where(PlacementSession.session_token == body.session_token))
        ).scalar_one_or_none()
        if ps is None or ps.user_id != user.id:
            raise HTTPException(status_code=404, detail="Assessment session not found")
        exists = (
            await db.execute(
                select(TutorAssessmentLinkSession).where(TutorAssessmentLinkSession.placement_session_id == ps.id)
            )
        ).scalar_one_or_none()
        if exists is None:
            db.add(TutorAssessmentLinkSession(link_id=link.id, placement_session_id=ps.id, user_id=user.id))
            await db.commit()
        return {"ok": True, "code": link.code}

    @router.post("/assessment-links", status_code=201)
    async def link_create(
        body: LinkCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        link = TutorAssessmentLink(
            tutor_profile_id=tp.id,
            code=await _unique_code(db),
            student_name=(body.student_name or "").strip() or None,
            student_email=(body.student_email or "").strip().lower() or None,
            note=(body.note or "").strip() or None,
        )
        db.add(link)
        await db.commit()
        await db.refresh(link)
        url = _link_url(link.code)
        emailed = False
        if link.student_email:
            emailed = bool(
                send_template(
                    "assessment_invite",
                    link.student_email,
                    name=link.student_name or "",
                    tutor_name=tp.display_name,
                    url=url,
                    code=link.code,
                ).get("ok")
            )
        return {
            "id": link.id,
            "code": link.code,
            "url": url,
            "student_name": link.student_name,
            "student_email": link.student_email,
            "emailed": emailed,
        }

    @router.get("/assessment-links")
    async def link_list(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        tp = await _tutor(db, user)
        links = (
            await db.execute(
                select(TutorAssessmentLink)
                .where(TutorAssessmentLink.tutor_profile_id == tp.id)
                .order_by(TutorAssessmentLink.created_at.desc())
                .limit(200)
            )
        ).scalars().all()
        out: list[dict] = []
        for link in links:
            sessions = (
                await db.execute(
                    select(TutorAssessmentLinkSession)
                    .where(TutorAssessmentLinkSession.link_id == link.id)
                    .order_by(TutorAssessmentLinkSession.id.desc())
                )
            ).scalars().all()
            latest = None
            if sessions:
                ps = await db.get(PlacementSession, sessions[0].placement_session_id)
                latest = _session_summary(ps, sessions[0])
            out.append(
                {
                    "id": link.id,
                    "code": link.code,
                    "url": _link_url(link.code),
                    "student_name": link.student_name,
                    "student_email": link.student_email,
                    "note": link.note,
                    "status": link.status,
                    "created_at": link.created_at.isoformat() if link.created_at else None,
                    "attempts": len(sessions),
                    "latest": latest,
                }
            )
        return out

    @router.delete("/assessment-links/{link_id}")
    async def link_revoke(
        link_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        link = await db.get(TutorAssessmentLink, link_id)
        if link is None or link.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Link not found")
        link.status = "revoked"
        await db.commit()
        return {"ok": True}

    @router.get("/assessment-links/{link_id}/report")
    async def link_report(
        link_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        link = await db.get(TutorAssessmentLink, link_id)
        if link is None or link.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Link not found")
        sessions = (
            await db.execute(
                select(TutorAssessmentLinkSession)
                .where(TutorAssessmentLinkSession.link_id == link.id)
                .order_by(TutorAssessmentLinkSession.id.desc())
            )
        ).scalars().all()
        attempts: list[dict] = []
        qcache: dict[str, PlacementQuestion | None] = {}
        for ls in sessions:
            ps = await db.get(PlacementSession, ls.placement_session_id)
            summary = _session_summary(ps, ls)
            attempt: dict[str, Any] = {**summary, "student": None, "answers": [], "report": None}
            if ps is not None:
                u = await db.get(User, ls.user_id) if ls.user_id else None
                attempt["student"] = {"name": u.full_name if u else None, "email": u.email if u else None}
                result = _loads(ps.result_json, {})
                pub = result.get("public_report") or {}
                attempt["report"] = {
                    "headline_en": pub.get("headline_en"),
                    "headline_ar": pub.get("headline_ar"),
                    "summary_en": pub.get("summary_en"),
                    "summary_ar": pub.get("summary_ar"),
                    "strengths": [
                        {"label_en": s.get("label_en"), "label_ar": s.get("label_ar")} for s in pub.get("strengths") or []
                    ],
                    "areas_to_improve": [
                        {"label_en": s.get("label_en"), "label_ar": s.get("label_ar")}
                        for s in pub.get("areas_to_improve") or []
                    ],
                    "limited_evidence": [
                        {"label_en": s.get("label_en"), "label_ar": s.get("label_ar")}
                        for s in pub.get("limited_evidence") or []
                    ],
                }
                for a in _loads(ps.answers_json, []):
                    qid = str(a.get("question_id"))
                    if qid not in qcache:
                        qcache[qid] = (
                            await db.execute(select(PlacementQuestion).where(PlacementQuestion.question_id == qid))
                        ).scalars().first()
                    q = qcache[qid]
                    opts = _loads(q.options_json, []) if q else []
                    text_of = {str(o.get("id")): o.get("text_ar") for o in opts}
                    sel = a.get("selected_option_id")
                    attempt["answers"].append(
                        {
                            "question_id": qid,
                            "skill": a.get("skill"),
                            "difficulty": a.get("difficulty"),
                            "prompt_ar": q.prompt_ar if q else None,
                            "selected": text_of.get(str(sel)) if sel else None,
                            "correct_answer": text_of.get(str(q.correct_option_id)) if q else None,
                            "no_answer": bool(a.get("no_answer")),
                            "correct": bool(a.get("correct")),
                        }
                    )
            attempts.append(attempt)
        return {
            "link": {
                "id": link.id,
                "code": link.code,
                "url": _link_url(link.code),
                "student_name": link.student_name,
                "student_email": link.student_email,
                "note": link.note,
                "status": link.status,
            },
            "attempts": attempts,
        }

    # ---------------- Inbox (read + reply) ----------------
    @router.get("/inbox")
    async def inbox(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        me = (user.email or "").lower()
        rows = (
            await db.execute(
                select(DirectMessage)
                .where(or_(func.lower(DirectMessage.recipient_email) == me, DirectMessage.sender_user_id == user.id))
                .order_by(DirectMessage.created_at.asc())
                .limit(500)
            )
        ).scalars().all()
        confs: dict[int, MessageConfirmation] = {}
        if rows:
            for c in (
                await db.execute(
                    select(MessageConfirmation).where(MessageConfirmation.message_id.in_([m.id for m in rows]))
                )
            ).scalars().all():
                confs[c.message_id] = c
        sender_ids = {m.sender_user_id for m in rows if m.sender_user_id != user.id}
        senders: dict[int, User] = {}
        if sender_ids:
            for u in (await db.execute(select(User).where(User.id.in_(sender_ids)))).scalars().all():
                senders[u.id] = u
        names: dict[str, str | None] = {}
        threads: dict[str, dict] = {}
        for m in rows:
            mine = m.sender_user_id == user.id
            other = (m.recipient_email or "").lower() if mine else (senders[m.sender_user_id].email or "").lower()
            if not other:
                continue
            if not mine:
                names[other] = senders[m.sender_user_id].full_name
            t = threads.setdefault(
                other,
                {"email": other, "name": None, "unread": 0, "last_at": None, "last_preview": "", "child": None, "messages": []},
            )
            t["messages"].append(
                {
                    "id": m.id,
                    "mine": mine,
                    "subject": m.subject,
                    "body": m.body,
                    "related_child": m.related_child,
                    "is_read": bool(m.is_read) or mine,
                    "created_at": m.created_at.isoformat() if m.created_at else None,
                    "confirmation": _conf_dict(confs.get(m.id)),
                }
            )
            if not mine and not m.is_read:
                t["unread"] += 1
            t["last_at"] = m.created_at.isoformat() if m.created_at else t["last_at"]
            t["last_preview"] = (m.body or "")[:120]
            if m.related_child:
                t["child"] = m.related_child
        # Fill names for recipients we only wrote to
        missing = [e for e in threads if not names.get(e)]
        if missing:
            for u in (
                await db.execute(select(User).where(func.lower(User.email).in_(missing)))
            ).scalars().all():
                names[(u.email or "").lower()] = u.full_name
        for e, t in threads.items():
            t["name"] = names.get(e) or t["child"]
        ordered = sorted(threads.values(), key=lambda x: x["last_at"] or "", reverse=True)
        return {"threads": ordered, "unread": sum(t["unread"] for t in ordered)}

    @router.post("/inbox/read")
    async def inbox_read(
        body: ReadBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        other = (
            await db.execute(select(User).where(func.lower(User.email) == body.email.strip().lower()))
        ).scalar_one_or_none()
        if other is None:
            return {"ok": True, "marked": 0}
        rows = (
            await db.execute(
                select(DirectMessage).where(
                    DirectMessage.sender_user_id == other.id,
                    func.lower(DirectMessage.recipient_email) == (user.email or "").lower(),
                    DirectMessage.is_read.is_(False),
                )
            )
        ).scalars().all()
        for m in rows:
            m.is_read = True
        await db.commit()
        return {"ok": True, "marked": len(rows)}

    # ---------------- Message confirmation ----------------
    @router.post("/messages/{message_id}/request-confirmation")
    async def msg_request_confirmation(
        message_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        m = await db.get(DirectMessage, message_id)
        if m is None or m.sender_user_id != user.id:
            raise HTTPException(status_code=404, detail="Message not found")
        row = (
            await db.execute(select(MessageConfirmation).where(MessageConfirmation.message_id == m.id))
        ).scalar_one_or_none()
        if row is None:
            db.add(MessageConfirmation(message_id=m.id, requested_by_user_id=user.id))
            recipient = (
                await db.execute(select(User).where(func.lower(User.email) == (m.recipient_email or "").lower()))
            ).scalar_one_or_none()
            if recipient is not None:
                await _notify_user(
                    db,
                    recipient.id,
                    title=f"Please confirm: {m.subject}"[:200],
                    body="This message needs your confirmation. Open Messages and press Confirm.",
                    kind="message_confirm",
                )
            await db.commit()
        return {"ok": True}

    @router.post("/messages/{message_id}/confirm")
    async def msg_confirm(
        message_id: int,
        body: ConfirmBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        m = await db.get(DirectMessage, message_id)
        if m is None or (m.recipient_email or "").lower() != (user.email or "").lower():
            raise HTTPException(status_code=404, detail="Message not found")
        row = (
            await db.execute(select(MessageConfirmation).where(MessageConfirmation.message_id == m.id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=400, detail="This message does not need a confirmation")
        if row.confirmed_at is not None:
            return {"ok": True, "already": True}
        row.confirmed_at = datetime.now(timezone.utc)
        row.confirmed_by_user_id = user.id
        row.response_note = (body.note or "").strip() or None
        m.is_read = True
        who = user.full_name or user.email
        await _notify_user(
            db,
            m.sender_user_id,
            title=f"Confirmed by {who}"[:200],
            body=f"“{m.subject}” was confirmed." + (f" Note: {row.response_note}" if row.response_note else ""),
            kind="message_confirmed",
        )
        sender = await db.get(User, m.sender_user_id)
        if sender is not None:
            send_template(
                "message_confirmed",
                sender.email,
                who=who,
                subject=m.subject or "",
                note=row.response_note or "",
            )
        await db.commit()
        return {"ok": True}

    @router.get("/messages/status")
    async def msg_status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Confirmation status for messages I sent or received, keyed by message id."""
        me = (user.email or "").lower()
        rows = (
            await db.execute(
                select(MessageConfirmation, DirectMessage)
                .join(DirectMessage, DirectMessage.id == MessageConfirmation.message_id)
                .where(or_(DirectMessage.sender_user_id == user.id, func.lower(DirectMessage.recipient_email) == me))
                .order_by(MessageConfirmation.id.desc())
                .limit(500)
            )
        ).all()
        return {str(c.message_id): _conf_dict(c) for c, _m in rows}

    # ---------------- Class roster ----------------
    async def _own_offering(db: AsyncSession, user: User, offering_id: int) -> tuple[TutorProfile, TutorOffering]:
        tp = await _tutor(db, user)
        o = await db.get(TutorOffering, offering_id)
        if o is None or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Class not found")
        return tp, o

    @router.post("/classes/{offering_id}/students", status_code=201)
    async def class_add_student(
        offering_id: int,
        body: AddStudentBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _tp, o = await _own_offering(db, user, offering_id)
        email = body.parent_email.strip().lower()
        name = body.student_name.strip()
        if "@" not in email:
            raise HTTPException(status_code=400, detail="Enter a valid parent email")
        existing = (
            await db.execute(
                select(TutorBooking).where(
                    TutorBooking.offering_id == o.id,
                    func.lower(TutorBooking.parent_email) == email,
                    func.lower(TutorBooking.student_name) == name.lower(),
                )
            )
        ).scalars().first()
        if existing is not None and existing.status == "Confirmed":
            raise HTTPException(status_code=409, detail="This student is already in the class")
        if o.capacity is not None:
            confirmed = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorBooking)
                    .where(TutorBooking.offering_id == o.id, TutorBooking.status.in_(("Confirmed", "AwaitingPayment")))
                )
            ).scalar_one()
            if int(confirmed or 0) >= int(o.capacity):
                raise HTTPException(status_code=400, detail="Class is at capacity — raise the capacity first")
        parent = (
            await db.execute(select(User).where(func.lower(User.email) == email))
        ).scalar_one_or_none()
        if existing is not None:
            existing.status = "Confirmed"
            if body.note:
                existing.note = body.note.strip()
            booking = existing
        else:
            booking = TutorBooking(
                offering_id=o.id,
                parent_user_id=parent.id if parent else None,
                student_name=name,
                parent_email=email,
                note=(body.note or "").strip() or None,
                status="Confirmed",
            )
            db.add(booking)
        await db.flush()
        emailed = False
        if body.notify:
            title = "Added to class"
            text = f"{name} was added to {o.title}."
            await _notify_user(db, parent.id if parent else None, title=title, body=text, kind="booking_approved")
            emailed = bool(
                send_template(
                    "class_added",
                    email,
                    student_name=name,
                    class_name=o.title,
                    tutor_name=_tp.display_name,
                    url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
                ).get("ok")
            )
        await db.commit()
        return {"ok": True, "booking_id": booking.id, "emailed": emailed}

    @router.post("/classes/{offering_id}/students/{booking_id}/remove")
    async def class_remove_student(
        offering_id: int,
        booking_id: int,
        body: RemoveStudentBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _tp, o = await _own_offering(db, user, offering_id)
        b = await db.get(TutorBooking, booking_id)
        if b is None or b.offering_id != o.id:
            raise HTTPException(status_code=404, detail="Student not found in this class")
        name, email = b.student_name, (b.parent_email or "").lower()
        parent_id = b.parent_user_id
        if body.delete:
            await db.delete(b)
        else:
            b.status = "Cancelled"
        if body.notify:
            parent = (
                await db.execute(select(User).where(func.lower(User.email) == email))
            ).scalar_one_or_none()
            uid = parent_id or (parent.id if parent else None)
            reason = (body.reason or "").strip()
            text = f"{name} was removed from {o.title}." + (f" Reason: {reason}" if reason else "")
            await _notify_user(db, uid, title="Removed from class", body=text, kind="booking_removed")
            send_template("class_removed", email, student_name=name, class_name=o.title, reason=reason)
        await db.commit()
        return {"ok": True}

    # ---------------- Arabic public profile ----------------
    def _details(tp: TutorProfile) -> dict:
        d = _loads(getattr(tp, "details_json", None), {})
        return d if isinstance(d, dict) else {}

    @router.get("/profile-ar")
    async def profile_ar_get(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        d = _details(tp)
        return {
            "display_name_ar": tp.display_name_ar or "",
            "bio_ar": d.get("bio_ar") or "",
            "subjects_ar": d.get("subjects_ar") or "",
        }

    @router.put("/profile-ar")
    async def profile_ar_put(
        body: ProfileArBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor(db, user)
        data = body.model_dump(exclude_unset=True)
        d = _details(tp)
        if "display_name_ar" in data:
            tp.display_name_ar = (data["display_name_ar"] or "").strip() or None
        if "bio_ar" in data:
            d["bio_ar"] = (data["bio_ar"] or "").strip()
        if "subjects_ar" in data:
            d["subjects_ar"] = (data["subjects_ar"] or "").strip()
        tp.details_json = json.dumps(d, ensure_ascii=False)
        await db.commit()
        return {"ok": True}

    @router.get("/public/tutors/{slug}/ar")
    async def public_profile_ar(slug: str, db: AsyncSession = Depends(get_db)) -> dict:
        tp = (await db.execute(select(TutorProfile).where(TutorProfile.slug == slug))).scalar_one_or_none()
        if tp is None or not tp.is_listed:
            raise HTTPException(status_code=404, detail="Tutor not found")
        d = _details(tp)
        return {
            "display_name_ar": tp.display_name_ar,
            "bio_ar": d.get("bio_ar") or None,
            "subjects_ar": d.get("subjects_ar") or None,
        }


register_module(
    ModuleSpec(
        code="tutor_tools",
        name="Tutor tools",
        description="Assessment links, message inbox, class roster and Arabic profile for tutors",
        default_enabled=True,
        register=register,
    )
)
