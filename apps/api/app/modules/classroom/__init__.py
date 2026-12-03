import json
from datetime import date, datetime, timedelta, timezone
from typing import Literal
from urllib.parse import quote, urlencode

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, get_current_user_optional
from app.core.management_access import require_online_classes
from app.db.session import get_db
from app.models import (
    AppNotification,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    DevicePushToken,
    Enrollment,
    GlobalRole,
    LiveClassDemoRedemption,
    LiveClassJoin,
    LiveClassSession,
    Membership,
    MembershipRole,
    Organisation,
    PlatformHrSettings,
    StudentProfile,
    TutorBooking,
    TutorOffering,
    TutorProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.push import send_expo_push
from app.services.tutor_sessions import materialise_offering_sessions

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
}


class TokenBody(BaseModel):
    room: str = Field(default="demo-class", min_length=2, max_length=64)
    identity: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=120)
    role: Literal["teacher", "student"] = "student"
    teacher_code: str | None = None
    session_id: int | None = None
    use_free_demo: bool = False


class SessionBody(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    room_name: str | None = Field(default=None, max_length=64)
    class_group_id: int | None = None
    host_name: str | None = Field(default=None, max_length=200)
    scheduled_start: datetime | None = None
    start_now: bool = False
    delivery_mode: Literal["online", "in_school"] = "online"


class TutorStartBody(BaseModel):
    title: str = Field(default="Live class", min_length=1, max_length=200)
    offering_id: int | None = None


class EndSessionBody(BaseModel):
    reason: str | None = Field(default=None, max_length=2000)
    emergency: bool = False


class JoinSessionBody(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    role: Literal["teacher", "student"] | None = None
    teacher_code: str | None = None
    use_free_demo: bool = False


async def _teacher_code_ok(db: AsyncSession, code: str | None, tutor: TutorProfile | None = None) -> bool:
    raw = (code or "").strip()
    if not raw:
        return False
    if raw == (settings.classroom_teacher_code or "").strip():
        return True
    if tutor and (tutor.classroom_password or "").strip() == raw:
        return True
    match = (
        await db.execute(select(TutorProfile).where(TutorProfile.classroom_password == raw))
    ).scalar_one_or_none()
    return match is not None


def _mint_token(*, identity: str, name: str, room: str, is_teacher: bool) -> str:
    try:
        from livekit import api
    except ImportError as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail="livekit-api package not installed") from exc

    grants = api.VideoGrants(
        room_join=True,
        room=room,
        can_publish=True,
        can_subscribe=True,
        can_publish_data=True,
        room_admin=is_teacher,
    )
    # ClearClass UI treats metadata.role === "admin" as teacher
    meta = json.dumps({"role": "admin" if is_teacher else "student"})
    token = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name(name)
        .with_metadata(meta)
        .with_grants(grants)
        .with_ttl(timedelta(hours=4))
    )
    return token.to_jwt()


def _slug_room(raw: str) -> str:
    room = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in raw.strip())[:64]
    return room.strip("-_") or "demo-class"


def _session_out(s: LiveClassSession, org_name: str | None = None, join_count: int = 0) -> dict:
    join_url = None
    if settings.livekit_enabled and s.status != "ended" and (s.delivery_mode or "online") == "online":
        join_url = f"{settings.classroom_web_url.rstrip('/')}/room/{quote(s.room_name)}"
    return {
        "id": s.id,
        "session_id": s.id,
        "organisation_id": s.organisation_id,
        "tutor_profile_id": s.tutor_profile_id,
        "offering_id": s.offering_id,
        "class_id": s.offering_id,
        "school_name": org_name,
        "title": s.title,
        "room_name": s.room_name,
        "class_group_id": s.class_group_id,
        "host_name": s.host_name,
        "delivery_mode": s.delivery_mode or "online",
        "status": s.status,
        "provider": s.provider,
        "recording_url": s.recording_url,
        "scheduled_start": s.scheduled_start.isoformat() if s.scheduled_start else None,
        "started_at": s.started_at.isoformat() if s.started_at else None,
        "ended_at": s.ended_at.isoformat() if s.ended_at else None,
        "join_count": join_count,
        "classroom_url": join_url,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


async def _org_for_staff(db: AsyncSession, user: User, organisation_id: int | None) -> Organisation:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == organisation_id))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org
    staff = [m for m in (user.memberships or []) if m.role in STAFF_ROLES]
    if not staff:
        raise HTTPException(status_code=403, detail="School staff only")
    oid = organisation_id or staff[0].organisation_id
    if not any(m.organisation_id == oid for m in staff):
        raise HTTPException(status_code=403, detail="Not a member of this organisation")
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    return org


def _is_staff(user: User, org_id: int | None) -> bool:
    if org_id is None:
        return False
    if user.global_role == GlobalRole.platform_admin:
        return True
    return any(
        m.organisation_id == org_id and m.role in STAFF_ROLES for m in (user.memberships or [])
    )


async def _tutor_for_user(db: AsyncSession, user: User) -> TutorProfile | None:
    return (
        await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))
    ).scalar_one_or_none()


async def _platform_settings(db: AsyncSession) -> PlatformHrSettings:
    row = await db.get(PlatformHrSettings, 1)
    if row is None:
        row = PlatformHrSettings(id=1)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


async def _demo_count(db: AsyncSession, email: str, tutor_profile_id: int | None) -> int:
    stmt = select(func.count()).select_from(LiveClassDemoRedemption).where(
        LiveClassDemoRedemption.email == email.lower()
    )
    if tutor_profile_id is not None:
        stmt = stmt.where(LiveClassDemoRedemption.tutor_profile_id == tutor_profile_id)
    return int((await db.execute(stmt)).scalar_one() or 0)


async def _has_paid_tutor_access(db: AsyncSession, user: User, tutor_profile_id: int) -> bool:
    offering_ids = (
        await db.execute(select(TutorOffering.id).where(TutorOffering.tutor_profile_id == tutor_profile_id))
    ).scalars().all()
    if not offering_ids:
        return False
    email = (user.email or "").lower()
    booking = (
        await db.execute(
            select(TutorBooking).where(
                TutorBooking.offering_id.in_(offering_ids),
                TutorBooking.status == "Confirmed",
                (
                    (TutorBooking.parent_user_id == user.id)
                    | (func.lower(TutorBooking.parent_email) == email)
                ),
            ).limit(1)
        )
    ).scalar_one_or_none()
    return booking is not None


async def _assert_student_join_access(
    db: AsyncSession,
    *,
    user: User,
    session: LiveClassSession,
    use_free_demo: bool,
) -> str:
    """Return access_via: paid | demo | member | staff."""
    if session.organisation_id and _is_staff(user, session.organisation_id):
        return "staff"
    if session.tutor_profile_id:
        tutor = await db.get(TutorProfile, session.tutor_profile_id)
        if tutor and tutor.user_id == user.id:
            return "staff"
        if await _has_paid_tutor_access(db, user, session.tutor_profile_id):
            return "paid"
        settings_row = await _platform_settings(db)
        max_demos = tutor.max_free_demos if tutor and tutor.max_free_demos is not None else settings_row.max_free_demos_per_email
        used = await _demo_count(db, user.email or "", session.tutor_profile_id)
        if use_free_demo and used < int(max_demos or 0):
            db.add(
                LiveClassDemoRedemption(
                    email=(user.email or "").lower(),
                    tutor_profile_id=session.tutor_profile_id,
                    session_id=session.id,
                )
            )
            return "demo"
        raise HTTPException(
            status_code=402,
            detail={
                "code": "payment_required",
                "message": "Pay or book before joining, or use a free demo if available.",
                "demos_used": used,
                "demos_max": int(max_demos or 0),
                "demos_remaining": max(0, int(max_demos or 0) - used),
            },
        )
    # School session
    member = any(m.organisation_id == session.organisation_id for m in (user.memberships or []))
    if member or user.global_role == GlobalRole.platform_admin:
        return "member"
    raise HTTPException(status_code=403, detail="Not a member of this school")


async def _notify_session_started(db: AsyncSession, session: LiveClassSession) -> None:
    user_ids: set[int] = set()
    if session.organisation_id:
        user_ids |= set(
            (
                await db.execute(
                    select(Membership.user_id).where(Membership.organisation_id == session.organisation_id)
                )
            ).scalars().all()
        )
    if session.tutor_profile_id:
        if session.offering_id:
            offering_ids = [session.offering_id]
        else:
            offering_ids = list(
                (
                    await db.execute(
                        select(TutorOffering.id).where(TutorOffering.tutor_profile_id == session.tutor_profile_id)
                    )
                ).scalars().all()
            )
        if offering_ids:
            bookings = (
                await db.execute(
                    select(TutorBooking).where(
                        TutorBooking.offering_id.in_(offering_ids),
                        TutorBooking.status == "Confirmed",
                    )
                )
            ).scalars().all()
            emails = {(b.parent_email or "").strip().lower() for b in bookings if b.parent_email}
            for b in bookings:
                if b.parent_user_id:
                    user_ids.add(b.parent_user_id)
            if emails:
                parent_ids = (
                    await db.execute(select(User.id).where(func.lower(User.email).in_(emails)))
                ).scalars().all()
                user_ids |= set(parent_ids)
    if not user_ids:
        return
    for uid in user_ids:
        db.add(
            AppNotification(
                user_id=uid,
                title="Live class started",
                body=f"{session.title} is live now — join from Live classes.",
                kind="live_class_started",
                read=False,
            )
        )
    tokens = (
        await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id.in_(user_ids)))
    ).scalars().all()
    if tokens:
        send_expo_push(
            tokens=list(tokens),
            title="Live class started",
            body=session.title,
            data={
                "kind": "live_class_started",
                "session_id": session.id,
                "offering_id": session.offering_id,
                "room_name": session.room_name,
            },
        )


async def _mark_live_attendance(db: AsyncSession, session: LiveClassSession, user: User | None) -> None:
    if not session.class_group_id or user is None:
        return
    students = (
        await db.execute(
            select(StudentProfile)
            .join(Enrollment, Enrollment.student_id == StudentProfile.id)
            .where(
                Enrollment.class_group_id == session.class_group_id,
                Enrollment.status == "Active",
                StudentProfile.guardian_email == user.email.lower(),
            )
        )
    ).scalars().all()
    if not students:
        return
    today = date.today()
    att = (
        await db.execute(
            select(AttendanceSession).where(
                AttendanceSession.class_group_id == session.class_group_id,
                AttendanceSession.session_date == today,
            )
        )
    ).scalar_one_or_none()
    if att is None:
        att = AttendanceSession(
            class_group_id=session.class_group_id,
            session_date=today,
            status="Taken",
            taken_by=f"live:{session.room_name}",
        )
        db.add(att)
        await db.flush()
    for student in students:
        existing = (
            await db.execute(
                select(AttendanceMark).where(
                    AttendanceMark.session_id == att.id,
                    AttendanceMark.student_id == student.id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(AttendanceMark(session_id=att.id, student_id=student.id, status="present", note="live join"))
        elif existing.status == "absent":
            existing.status = "present"
            existing.note = "live join"


def register(router: APIRouter) -> None:
    @router.get("/status")
    def classroom_status() -> dict:
        return {
            "module": "classroom",
            "livekit_enabled": settings.livekit_enabled,
            "livekit_url": settings.livekit_url if settings.livekit_enabled else None,
            "classroom_web_url": settings.classroom_web_url,
            "message": "LiveKit ready" if settings.livekit_enabled else "LiveKit disabled — set LIVEKIT_ENABLED=true",
            "default_room": "demo-class",
            "recording": "cloud",
        }

    @router.post("/livekit/token")
    async def livekit_token(
        payload: TokenBody,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        if not settings.livekit_enabled:
            raise HTTPException(status_code=503, detail="LiveKit is disabled")
        if not (settings.livekit_api_key and settings.livekit_api_secret and settings.livekit_url):
            raise HTTPException(status_code=503, detail="LiveKit secrets not configured")

        session: LiveClassSession | None = None
        if payload.session_id is not None:
            session = (
                await db.execute(select(LiveClassSession).where(LiveClassSession.id == payload.session_id))
            ).scalar_one_or_none()
            if session is None:
                raise HTTPException(status_code=404, detail="Session not found")
            if session.status == "ended":
                raise HTTPException(status_code=409, detail="Session ended")
            if (session.delivery_mode or "online") != "online":
                raise HTTPException(status_code=409, detail="This class is in-school only")

        is_teacher = payload.role == "teacher"
        if is_teacher:
            staff_ok = bool(user and session and _is_staff(user, session.organisation_id))
            tutor = await _tutor_for_user(db, user) if user else None
            tutor_ok = bool(tutor and session and session.tutor_profile_id == tutor.id)
            tutor_start_ok = bool(tutor and not session)  # ad-hoc tutor lobby
            code_ok = await _teacher_code_ok(db, payload.teacher_code, tutor)
            if not staff_ok and not tutor_ok and not tutor_start_ok and not code_ok:
                raise HTTPException(status_code=403, detail="Invalid teacher code")

        if session and payload.role == "student":
            if user is None:
                raise HTTPException(status_code=401, detail="Sign in required")
            await _assert_student_join_access(
                db, user=user, session=session, use_free_demo=payload.use_free_demo
            )

        room = _slug_room(session.room_name if session else payload.room)
        identity = payload.identity.strip().replace(" ", "-")[:64]
        token = _mint_token(
            identity=identity,
            name=payload.name.strip(),
            room=room,
            is_teacher=is_teacher,
        )

        if session is not None:
            db.add(
                LiveClassJoin(
                    session_id=session.id,
                    user_id=user.id if user else None,
                    display_name=payload.name.strip(),
                    role=payload.role,
                )
            )
            if session.status == "scheduled" and is_teacher:
                session.status = "live"
                session.started_at = datetime.now(timezone.utc)
                await _notify_session_started(db, session)
            await _mark_live_attendance(db, session, user)
            await db.commit()

        qs = urlencode(
            {
                "token": token,
                "url": settings.livekit_url,
                "name": payload.name.strip(),
                "role": payload.role,
            }
        )
        return {
            "token": token,
            "url": settings.livekit_url,
            "room": room,
            "identity": identity,
            "role": payload.role,
            "name": payload.name.strip(),
            "session_id": session.id if session else None,
            "classroom_url": f"{settings.classroom_web_url.rstrip('/')}/room/{quote(room)}?{qs}",
        }

    @router.post("/tutor/start", status_code=201)
    async def tutor_start(
        payload: TutorStartBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Tutor starts a live session from hub or mobile (default-on Live Classroom)."""
        if not settings.livekit_enabled:
            raise HTTPException(status_code=503, detail="LiveKit is disabled")
        tutor = await _tutor_for_user(db, user)
        if tutor is None:
            raise HTTPException(status_code=403, detail="Tutor profile required")
        title = payload.title.strip()
        offering: TutorOffering | None = None
        if payload.offering_id is not None:
            offering = await db.get(TutorOffering, payload.offering_id)
            if offering is None or offering.tutor_profile_id != tutor.id:
                raise HTTPException(status_code=404, detail="Offering not found")
            title = offering.title or title
            await materialise_offering_sessions(
                db,
                offering,
                weeks=4,
                host_user_id=user.id,
                host_name=tutor.display_name or user.full_name or user.email,
            )

        now = datetime.now(timezone.utc)
        today = now.date()
        session: LiveClassSession | None = None
        if offering is not None:
            # Prefer today's scheduled row for this class
            candidates = (
                await db.execute(
                    select(LiveClassSession)
                    .where(
                        LiveClassSession.offering_id == offering.id,
                        LiveClassSession.status.in_(("scheduled", "live")),
                    )
                    .order_by(LiveClassSession.scheduled_start.asc())
                )
            ).scalars().all()
            for row in candidates:
                if row.status == "live":
                    session = row
                    break
                if row.scheduled_start and row.scheduled_start.astimezone(timezone.utc).date() == today:
                    session = row
                    break
            if session is None and candidates:
                # Closest upcoming / same-day fallback
                session = candidates[0]
        else:
            # Ad-hoc Start: reuse one live room instead of stacking duplicates for students
            session = (
                await db.execute(
                    select(LiveClassSession)
                    .where(
                        LiveClassSession.tutor_profile_id == tutor.id,
                        LiveClassSession.offering_id.is_(None),
                        LiveClassSession.status == "live",
                    )
                    .order_by(LiveClassSession.started_at.desc(), LiveClassSession.id.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()

        # Close other live sessions for this tutor so students only see the active one
        extras = (
            await db.execute(
                select(LiveClassSession).where(
                    LiveClassSession.tutor_profile_id == tutor.id,
                    LiveClassSession.status == "live",
                    LiveClassSession.id != (session.id if session else -1),
                )
            )
        ).scalars().all()
        for old in extras:
            old.status = "ended"
            old.ended_at = now

        if session is None:
            room = _slug_room(f"tutor-{tutor.id}-{int(now.timestamp())}")
            session = LiveClassSession(
                organisation_id=None,
                tutor_profile_id=tutor.id,
                offering_id=offering.id if offering else None,
                title=title,
                room_name=room,
                host_user_id=user.id,
                host_name=tutor.display_name or user.full_name or user.email,
                delivery_mode="online",
                status="live",
                scheduled_start=now,
                started_at=now,
            )
            db.add(session)
            await db.flush()
        else:
            session.title = title
            session.host_user_id = user.id
            session.host_name = tutor.display_name or user.full_name or user.email
            session.status = "live"
            session.started_at = now
            if not session.scheduled_start:
                session.scheduled_start = now
            if offering is not None:
                session.offering_id = offering.id

        await _notify_session_started(db, session)
        display = tutor.display_name or user.full_name or user.email
        identity = f"teacher-{user.id}-{session.id}"[:64]
        token = _mint_token(identity=identity, name=display, room=session.room_name, is_teacher=True)
        db.add(
            LiveClassJoin(
                session_id=session.id,
                user_id=user.id,
                display_name=display,
                role="teacher",
                access_via="staff",
            )
        )
        await db.commit()
        await db.refresh(session)
        qs = urlencode({"token": token, "url": settings.livekit_url, "name": display, "role": "teacher"})
        out = _session_out(session)
        out.update(
            {
                "token": token,
                "url": settings.livekit_url,
                "identity": identity,
                "role": "teacher",
                "name": display,
                "classroom_url": f"{settings.classroom_web_url.rstrip('/')}/room/{quote(session.room_name)}?{qs}",
            }
        )
        return out

    @router.get("/tutor/calendar")
    async def tutor_calendar(
        weeks: int = Query(4, ge=1, le=12),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Tutor agenda: scheduled/live sessions + class ids for home calendar."""
        tutor = await _tutor_for_user(db, user)
        if tutor is None:
            raise HTTPException(status_code=403, detail="Tutor profile required")
        offerings = (
            await db.execute(
                select(TutorOffering).where(
                    TutorOffering.tutor_profile_id == tutor.id,
                    TutorOffering.status != "Archived",
                )
            )
        ).scalars().all()
        host = tutor.display_name or user.full_name or user.email
        for o in offerings:
            await materialise_offering_sessions(db, o, weeks=weeks, host_user_id=user.id, host_name=host)
        await db.commit()

        now = datetime.now(timezone.utc)
        horizon = now + timedelta(weeks=weeks)
        rows = (
            await db.execute(
                select(LiveClassSession)
                .where(
                    LiveClassSession.tutor_profile_id == tutor.id,
                    LiveClassSession.status.in_(("scheduled", "live")),
                    (
                        (LiveClassSession.scheduled_start == None)  # noqa: E711
                        | (LiveClassSession.scheduled_start <= horizon)
                    ),
                )
                .order_by(LiveClassSession.scheduled_start.asc(), LiveClassSession.id.asc())
                .limit(200)
            )
        ).scalars().all()
        live = [_session_out(s, "Tutor") for s in rows if s.status == "live"]
        scheduled = [_session_out(s, "Tutor") for s in rows if s.status == "scheduled"]
        return {
            "live": live,
            "scheduled": scheduled,
            "sessions": live + scheduled,
            "offerings": [
                {
                    "id": o.id,
                    "class_id": o.id,
                    "title": o.title,
                    "days_of_week": o.days_of_week,
                    "start_time": o.start_time,
                    "end_time": o.end_time,
                    "status": o.status,
                }
                for o in offerings
            ],
        }

    @router.post("/tutor/offerings/{offering_id}/materialise")
    async def tutor_materialise(
        offering_id: int,
        weeks: int = Query(4, ge=1, le=12),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tutor = await _tutor_for_user(db, user)
        if tutor is None:
            raise HTTPException(status_code=403, detail="Tutor profile required")
        offering = await db.get(TutorOffering, offering_id)
        if offering is None or offering.tutor_profile_id != tutor.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        created = await materialise_offering_sessions(
            db,
            offering,
            weeks=weeks,
            host_user_id=user.id,
            host_name=tutor.display_name or user.full_name or user.email,
        )
        await db.commit()
        return {"ok": True, "created": len(created), "class_id": offering.id}

    @router.get("/sessions")
    async def list_sessions(
        organisation_id: int | None = None,
        status: str | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_staff(db, user, organisation_id)
        await require_online_classes(db, org)
        stmt = (
            select(LiveClassSession)
            .where(LiveClassSession.organisation_id == org.id)
            .order_by(LiveClassSession.created_at.desc())
            .limit(limit)
        )
        if status:
            stmt = stmt.where(LiveClassSession.status == status)
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for s in rows:
            count = len(
                (
                    await db.execute(select(LiveClassJoin).where(LiveClassJoin.session_id == s.id))
                ).scalars().all()
            )
            out.append(_session_out(s, org.name, count))
        return out

    @router.get("/sessions/live")
    async def list_live_public(
        limit: int = Query(30, ge=1, le=100),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        """Live now, or scheduled starting within 10 minutes (countdown / early A/V join)."""
        from sqlalchemy import or_

        now = datetime.now(timezone.utc)
        soon = now + timedelta(minutes=10)
        # Live rooms, or scheduled classes whose start is within the next 10 minutes
        # (also keep scheduled that already passed start but are not ended — waiting for host).
        visible = or_(
            LiveClassSession.status == "live",
            (
                (LiveClassSession.status == "scheduled")
                & (LiveClassSession.scheduled_start.isnot(None))
                & (LiveClassSession.scheduled_start <= soon)
                & (LiveClassSession.scheduled_start >= now - timedelta(hours=2))
            ),
        )
        if user.global_role == GlobalRole.platform_admin:
            rows = (
                await db.execute(
                    select(LiveClassSession)
                    .where(visible)
                    .order_by(LiveClassSession.created_at.desc())
                    .limit(limit)
                )
            ).scalars().all()
        else:
            org_ids = {m.organisation_id for m in (user.memberships or [])}
            tutor = await _tutor_for_user(db, user)
            clauses = []
            if org_ids:
                clauses.append(LiveClassSession.organisation_id.in_(org_ids))
            if tutor:
                clauses.append(LiveClassSession.tutor_profile_id == tutor.id)
            # Tutor sessions for confirmed bookings
            email = (user.email or "").lower()
            booked_tutor_ids = (
                await db.execute(
                    select(TutorOffering.tutor_profile_id)
                    .join(TutorBooking, TutorBooking.offering_id == TutorOffering.id)
                    .where(
                        TutorBooking.status == "Confirmed",
                        (
                            (TutorBooking.parent_user_id == user.id)
                            | (func.lower(TutorBooking.parent_email) == email)
                        ),
                    )
                )
            ).scalars().all()
            if booked_tutor_ids:
                clauses.append(LiveClassSession.tutor_profile_id.in_(set(booked_tutor_ids)))
            if not clauses:
                return []

            rows = (
                await db.execute(
                    select(LiveClassSession)
                    .where(
                        visible,
                        or_(*clauses),
                    )
                    .order_by(LiveClassSession.created_at.desc())
                    .limit(limit)
                )
            ).scalars().all()
        org_ids_found = {r.organisation_id for r in rows if r.organisation_id}
        orgs = {
            o.id: o.name
            for o in (
                await db.execute(select(Organisation).where(Organisation.id.in_(org_ids_found or {-1})))
            ).scalars().all()
        }
        return [_session_out(s, orgs.get(s.organisation_id) if s.organisation_id else "Tutor") for s in rows]

    @router.post("/sessions", status_code=201)
    async def create_session(
        payload: SessionBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        await require_online_classes(db, org)
        if payload.class_group_id is not None:
            cg = (
                await db.execute(
                    select(ClassGroup).where(
                        ClassGroup.id == payload.class_group_id,
                        ClassGroup.organisation_id == org.id,
                    )
                )
            ).scalar_one_or_none()
            if cg is None:
                raise HTTPException(status_code=404, detail="Class group not found")

        base = payload.room_name or f"{org.slug or 'school'}-{int(datetime.now(timezone.utc).timestamp())}"
        room = _slug_room(base)
        exists = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.room_name == room))
        ).scalar_one_or_none()
        if exists:
            room = _slug_room(f"{room}-{user.id}")

        now = datetime.now(timezone.utc)
        start_now = payload.start_now and payload.delivery_mode == "online"
        session = LiveClassSession(
            organisation_id=org.id,
            title=payload.title.strip(),
            room_name=room,
            class_group_id=payload.class_group_id,
            host_user_id=user.id,
            host_name=payload.host_name or user.full_name or user.email,
            delivery_mode=payload.delivery_mode,
            status="live" if start_now else "scheduled",
            scheduled_start=payload.scheduled_start or now,
            started_at=now if start_now else None,
        )
        db.add(session)
        await db.flush()
        if start_now:
            await _notify_session_started(db, session)
        await db.commit()
        await db.refresh(session)
        return _session_out(session, org.name)

    @router.get("/sessions/{session_id}/joins")
    async def list_joins(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        tutor = await _tutor_for_user(db, user)
        ok = (
            _is_staff(user, session.organisation_id)
            or user.global_role == GlobalRole.platform_admin
            or (tutor and session.tutor_profile_id == tutor.id)
            or any(m.organisation_id == session.organisation_id for m in (user.memberships or []))
        )
        if not ok:
            raise HTTPException(status_code=403, detail="Forbidden")
        rows = (
            await db.execute(
                select(LiveClassJoin)
                .where(LiveClassJoin.session_id == session_id)
                .order_by(LiveClassJoin.joined_at.desc())
                .limit(200)
            )
        ).scalars().all()
        return [
            {
                "id": j.id,
                "display_name": j.display_name,
                "role": j.role,
                "user_id": j.user_id,
                "access_via": j.access_via,
                "joined_at": j.joined_at.isoformat() if j.joined_at else None,
            }
            for j in rows
        ]

    @router.post("/sessions/{session_id}/start")
    async def start_session(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        tutor = await _tutor_for_user(db, user)
        if session.organisation_id:
            await _org_for_staff(db, user, session.organisation_id)
            org = await db.get(Organisation, session.organisation_id)
            if org:
                await require_online_classes(db, org)
        elif not (tutor and session.tutor_profile_id == tutor.id) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Forbidden")
        if session.status == "ended":
            raise HTTPException(status_code=409, detail="Session ended")
        if (session.delivery_mode or "online") != "online":
            raise HTTPException(status_code=409, detail="In-school classes have no LiveKit room")
        session.status = "live"
        session.started_at = datetime.now(timezone.utc)
        await _notify_session_started(db, session)
        await db.commit()
        await db.refresh(session)
        org_name = None
        if session.organisation_id:
            org = await db.get(Organisation, session.organisation_id)
            org_name = org.name if org else None
        return _session_out(session, org_name)

    @router.post("/sessions/{session_id}/end")
    async def end_session(
        session_id: int,
        payload: EndSessionBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        tutor = await _tutor_for_user(db, user)
        if session.organisation_id:
            await _org_for_staff(db, user, session.organisation_id)
        elif not (tutor and session.tutor_profile_id == tutor.id) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Forbidden")
        body = payload or EndSessionBody()
        session.status = "ended"
        session.ended_at = datetime.now(timezone.utc)
        notified = 0
        if body.emergency and session.offering_id:
            reason = (body.reason or "Class ended early — emergency.").strip()
            bookings = (
                await db.execute(
                    select(TutorBooking).where(
                        TutorBooking.offering_id == session.offering_id,
                        TutorBooking.status == "Confirmed",
                    )
                )
            ).scalars().all()
            emails = {(b.parent_email or "").strip().lower() for b in bookings if b.parent_email}
            user_ids = {b.parent_user_id for b in bookings if b.parent_user_id}
            if emails:
                user_ids |= set(
                    (await db.execute(select(User.id).where(func.lower(User.email).in_(emails)))).scalars().all()
                )
            for uid in user_ids:
                if not uid:
                    continue
                db.add(
                    AppNotification(
                        user_id=uid,
                        title="Live class ended",
                        body=f"{session.title}: {reason[:180]}",
                        kind="class_emergency",
                        read=False,
                    )
                )
                notified += 1
            tokens = (
                await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id.in_(user_ids or {-1})))
            ).scalars().all()
            if tokens:
                send_expo_push(
                    tokens=list(tokens),
                    title="Live class ended",
                    body=f"{session.title}: {reason[:120]}",
                    data={"kind": "class_emergency", "session_id": session.id, "offering_id": session.offering_id},
                )
        await db.commit()
        await db.refresh(session)
        org_name = None
        if session.organisation_id:
            org = await db.get(Organisation, session.organisation_id)
            org_name = org.name if org else None
        out = _session_out(session, org_name)
        out["notified"] = notified
        out["emergency"] = bool(body.emergency)
        return out

    @router.post("/sessions/{session_id}/join")
    async def join_session(
        session_id: int,
        payload: JoinSessionBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if not settings.livekit_enabled:
            raise HTTPException(status_code=503, detail="LiveKit is disabled")
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        if session.status == "ended":
            raise HTTPException(status_code=409, detail="Session ended")
        if (session.delivery_mode or "online") != "online":
            raise HTTPException(status_code=409, detail="This class is in-school only")

        staff = _is_staff(user, session.organisation_id)
        tutor = await _tutor_for_user(db, user)
        tutor_host = bool(tutor and session.tutor_profile_id == tutor.id)
        platform_admin = user.global_role == GlobalRole.platform_admin
        role: Literal["teacher", "student"] = payload.role or (
            "teacher" if staff or tutor_host or platform_admin else "student"
        )
        if role == "teacher" and not staff and not tutor_host and not platform_admin:
            code_ok = await _teacher_code_ok(db, payload.teacher_code, tutor)
            if not code_ok:
                raise HTTPException(status_code=403, detail="Teacher role requires staff/tutor or teacher code")

        # Students may join only when live, or from 1 minute before scheduled start (A/V check).
        if role == "student" and session.status == "scheduled":
            start = session.scheduled_start
            if start is None:
                raise HTTPException(status_code=409, detail="Class has not started yet")
            if start.tzinfo is None:
                start = start.replace(tzinfo=timezone.utc)
            if datetime.now(timezone.utc) < start - timedelta(minutes=1):
                raise HTTPException(status_code=409, detail="Join opens 1 minute before class")

        access_via = "staff"
        if role == "student":
            access_via = await _assert_student_join_access(
                db, user=user, session=session, use_free_demo=payload.use_free_demo
            )

        display = (payload.display_name or user.full_name or user.email).strip()
        identity = f"{role}-{user.id}-{session.id}"[:64]
        token = _mint_token(identity=identity, name=display, room=session.room_name, is_teacher=role == "teacher")

        if session.status == "scheduled" and role == "teacher":
            session.status = "live"
            session.started_at = datetime.now(timezone.utc)
            await _notify_session_started(db, session)

        db.add(
            LiveClassJoin(
                session_id=session.id,
                user_id=user.id,
                display_name=display,
                role=role,
                access_via=access_via,
            )
        )
        await _mark_live_attendance(db, session, user)
        await db.commit()

        qs = urlencode({"token": token, "url": settings.livekit_url, "name": display, "role": role})
        classroom_url = f"{settings.classroom_web_url.rstrip('/')}/room/{quote(session.room_name)}?{qs}"
        return {
            "token": token,
            "url": settings.livekit_url,
            "room": session.room_name,
            "identity": identity,
            "role": role,
            "name": display,
            "session_id": session.id,
            "classroom_url": classroom_url,
            "status": session.status,
            "access_via": access_via,
        }

    @router.get("/access/{session_id}")
    async def join_access(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        settings_row = await _platform_settings(db)
        demos_max = int(settings_row.max_free_demos_per_email or 2)
        demos_used = 0
        paid = False
        if session.tutor_profile_id:
            tutor = await db.get(TutorProfile, session.tutor_profile_id)
            if tutor and tutor.max_free_demos is not None:
                demos_max = int(tutor.max_free_demos)
            demos_used = await _demo_count(db, user.email or "", session.tutor_profile_id)
            paid = await _has_paid_tutor_access(db, user, session.tutor_profile_id)
        else:
            paid = any(m.organisation_id == session.organisation_id for m in (user.memberships or []))
        return {
            "session_id": session.id,
            "paid": paid,
            "demos_used": demos_used,
            "demos_max": demos_max,
            "demos_remaining": max(0, demos_max - demos_used),
            "can_join": paid or demos_used < demos_max or _is_staff(user, session.organisation_id),
        }


register_module(
    ModuleSpec(
        code="classroom",
        name="Online Classroom",
        description="LiveKit live classes",
        default_enabled=True,
        register=register,
    )
)
