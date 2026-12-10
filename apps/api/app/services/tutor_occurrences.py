"""Occurrence-local schedule and roster facts. Never reconstruct old rosters from today's bookings."""
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException
from sqlalchemy import JSON, DateTime, ForeignKey, String, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, aliased, mapped_column

from app.db.base import Base
from app.models import LiveClassJoin, LiveClassSession, StudentProfile, TutorBooking, TutorOffering, TutorProfile, User
from app.services.tutor_connections import TutorParticipantConnection


class TutorOccurrenceFacts(Base):
    """New table (created by the normal API startup), no backfill or legacy table rewrite."""
    __tablename__ = "tutor_occurrence_facts"
    session_id: Mapped[int] = mapped_column(ForeignKey("live_class_sessions.id", ondelete="CASCADE"), primary_key=True)
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancellation_reason: Mapped[str | None] = mapped_column(String(500))
    # NULL = not captured. [] = captured, no confirmed bookings.
    roster: Mapped[list | None] = mapped_column(JSON(none_as_null=True))


def utc(dt):
    return (dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)) if dt else None


def utcnow():
    return datetime.now(timezone.utc)


def tutor_zone(name):
    try:
        return ZoneInfo(name or "UTC")
    except (ValueError, ZoneInfoNotFoundError):
        return ZoneInfo("UTC")


def duration(offering):
    # Existing tutor clients use 60 minutes for offerings without a duration.
    def minutes(raw):
        hh, mm, *_ = raw.split(":")
        t = time(int(hh), int(mm))
        return t.hour * 60 + t.minute

    try:
        delta = (minutes(offering.end_time) - minutes(offering.start_time)) % 1440
        return timedelta(minutes=delta or 60)
    except (AttributeError, ValueError):
        return timedelta(hours=1)


def window(row, offering, facts, now):
    start = utc(row.scheduled_start or row.started_at)
    actual_end = utc(row.ended_at)
    end = utc(facts.scheduled_end) if facts else None
    if not end and start and (row.offering_id or row.status == "scheduled"):
        end = actual_end or (start + duration(offering))
    opens = start - timedelta(minutes=15) if start else None
    eligible = row.status in ("scheduled", "live") and not actual_end
    scheduled = bool(row.offering_id or row.status == "scheduled" or (facts and facts.scheduled_end))
    if scheduled:
        eligible = bool(eligible and start and end and now < end)
    joinable = bool(eligible and (row.delivery_mode or "online") == "online" and
                    (not opens or now >= opens) and (start or row.status == "live"))
    cancellable = bool(eligible and scheduled)
    return end, opens, joinable, cancellable


async def details(db, row, *, for_update=False):
    facts = await db.get(TutorOccurrenceFacts, row.id, with_for_update=for_update, populate_existing=for_update)
    offering = await db.scalar(select(TutorOffering).where(
        TutorOffering.id == row.offering_id, TutorOffering.tutor_profile_id == row.tutor_profile_id,
    )) if row.offering_id else None
    return offering, facts


async def check_window(db, row):
    if row.organisation_id or not row.tutor_profile_id:
        return
    offering, facts = await details(db, row)
    now = utcnow()
    end, opens, joinable, _ = window(row, offering, facts, now)
    if not joinable:
        msg = "Join opens 15 minutes before class" if opens and now < opens else "Class is not open"
        raise HTTPException(409, msg)
    return min(end - now, timedelta(hours=4)) if end else None


def public_name(name):
    # Join display names fall back to login emails in older clients.
    return name.strip() if name and name.strip() and "@" not in name else "Student"


async def current_roster(db: AsyncSession, row: LiveClassSession):
    """Return one booking learner (or linked student accounts) and exact inbox recipients."""
    from app.modules.tutor_tools import TutorBookingMember

    if row.organisation_id or not row.offering_id:
        return [], set()
    owner = aliased(User)
    member = aliased(User)
    family_email = case((TutorBooking.parent_user_id.is_(None), TutorBooking.parent_email), else_=owner.email)
    query = (select(TutorBooking.id, TutorBooking.student_name, owner.id, family_email,
                    member.id, member.full_name)
             .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
             .outerjoin(owner, or_(owner.id == TutorBooking.parent_user_id,
                        TutorBooking.parent_user_id.is_(None) &
                        (func.lower(owner.email) == func.lower(TutorBooking.parent_email))))
             .outerjoin(TutorBookingMember, TutorBookingMember.booking_id == TutorBooking.id)
             .outerjoin(member, member.id == TutorBookingMember.user_id)
             .where(TutorBooking.offering_id == row.offering_id, TutorOffering.tutor_profile_id == row.tutor_profile_id,
                    TutorBooking.status == "Confirmed").order_by(TutorBooking.id, member.id))
    entries = {}
    recipients = set()
    for bid, label, owner_id, owner_email, uid, name in (await db.execute(query)):
        e = entries.setdefault(bid, (label, owner_id, owner_email, {}))
        if owner_id:
            recipients.add(owner_id)
        if uid:
            e[3][uid] = public_name(name)
            recipients.add(uid)
    # A legacy booking may identify a child only by a name within a specific
    # guardian's family. Never use a name globally, a stale parent_email, a
    # sibling, or this fallback in preference to accepted membership.
    guardian_emails = {email.lower() for _, _, email, members in entries.values() if email and not members}
    child_accounts = {}
    if guardian_emails:
        for email, name, uid in await db.execute(select(
            StudentProfile.guardian_email, StudentProfile.full_name, StudentProfile.user_id,
        ).where(func.lower(StudentProfile.guardian_email).in_(guardian_emails),
                StudentProfile.status == "Active")):
            child_accounts.setdefault((email.lower(), name.strip().casefold()), set()).add(uid)
    roster = {}
    for bid, (label, owner_id, email, members) in entries.items():
        accepted = set(members)
        if not members:
            linked = child_accounts.get(((email or "").lower(), label.strip().casefold()), set())
            if len(linked) == 1 and None not in linked:
                uid = next(iter(linked))
                members[uid] = public_name(label)
                recipients.add(uid)
        for uid, name in members.items() if members else [(None, public_name(label))]:
            key = ("student", uid) if uid else ("booking", bid)
            learner = roster.setdefault(key, {"name": name, "student_id": uid, "owners": [], "admitted": False})
            # A matching family profile identifies an inbox, not an accepted
            # room entitlement. Never penalize that child for lacking a join.
            if uid and (uid in accepted or uid == owner_id):
                learner["admitted"] = True
            if owner_id and owner_id not in learner["owners"]:
                learner["owners"].append(owner_id)
    # A school-only guardian (with no relationship to this private booking)
    # must not receive the private tutor's cancellation reason.
    return list(roster.values()), recipients


async def capture(db, row, roster=None):
    """Caller holds the occurrence lock; snapshot on first host transition or cancellation."""
    if row.organisation_id or not row.tutor_profile_id:
        return None
    offering, facts = await details(db, row, for_update=True)
    if facts is None:
        facts = TutorOccurrenceFacts(session_id=row.id)
        db.add(facts)
    if facts.scheduled_end is None and row.scheduled_start:
        facts.scheduled_end = utc(row.scheduled_start) + duration(offering)
    if facts.roster is None and row.offering_id:
        facts.roster = roster if roster is not None else (await current_roster(db, row))[0]
    return facts


def owned_session(user, session_id):
    return (select(LiveClassSession).join(TutorProfile, TutorProfile.id == LiveClassSession.tutor_profile_id)
            .where(LiveClassSession.id == session_id, LiveClassSession.organisation_id.is_(None),
                   TutorProfile.user_id == user.id))


async def attendance_history(db, row):
    offering, facts = await details(db, row)
    now = utcnow()
    end, _, _, _ = window(row, offering, facts, now)
    final = row.status not in ("scheduled", "live") or row.ended_at or (end and now >= end)
    if not final and row.status != "live":
        raise HTTPException(409, "Attendance is available once the occurrence is live")
    roster = facts.roster if facts else None
    # Only signed-in, non-host student join requests for this occurrence.
    joins = dict((await db.execute(select(
            LiveClassJoin.user_id, func.min(LiveClassJoin.display_name)
        ).where(LiveClassJoin.session_id == row.id, LiveClassJoin.role == "student",
                LiveClassJoin.user_id.is_not(None), or_(LiveClassJoin.access_via.is_(None),
                LiveClassJoin.access_via != "staff"), LiveClassJoin.user_id != (
                    select(TutorProfile.user_id).where(TutorProfile.id == row.tutor_profile_id).scalar_subquery()
                )).group_by(LiveClassJoin.user_id))).all())
    connections = (await db.execute(select(TutorParticipantConnection.user_id, TutorParticipantConnection.role)
                                    .where(TutorParticipantConnection.session_id == row.id,
                                           TutorParticipantConnection.connected_at.is_not(None)))).all()
    seen = {uid for uid, role in connections if role == "student" and uid in joins}
    held = bool(row.status != "cancelled" and (row.delivery_mode or "online") == "online"
                and any(role == "teacher" for _, role in connections))
    attendees, represented = [], set()
    for learner in roster or []:
        uid = learner["student_id"]
        owners = set(learner["owners"])
        if uid in seen:
            status = "present"
        elif final and held and learner.get("admitted") and uid not in joins and not owners.intersection(joins):
            # The identified account (or its guardian) never even obtained a
            # room credential. A credential without confirmation is UNKNOWN:
            # it may have connected during an API outage or between polls.
            status = "absent"
        else:
            status = "unknown"
        represented.add(uid)
        attendees.append({"name": learner["name"], "status": status})
    for uid, name in joins.items():
        if uid not in represented:
            attendees.append({"name": public_name(name), "status": "present" if uid in seen else "unknown"})
    return {"session_id": row.id, "status": row.status,
            "attendance_known": bool(final and roster is not None and held and all(a["status"] != "unknown" for a in attendees)),
            "attendees": sorted(attendees, key=lambda a: a["name"].casefold()),
            "attendance_basis": "participant_connected"}
