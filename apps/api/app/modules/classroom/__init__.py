import json
from datetime import date, datetime, timedelta, timezone
from functools import partial
from typing import Callable, Literal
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
    GlobalRole,
    LiveClassDemoRedemption,
    LiveClassJoin,
    LiveClassSession,
    MembershipRole,
    Organisation,
    PlatformHrSettings,
    TutorOffering,
    TutorProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.push import send_expo_push
from app.services.school_session_access import (
    active_roster, pupil_or_guardian, school_attendee_scope, school_host, school_host_scope, school_recipients,
)
from app.services.tutor_session_access import booked_session_recipients, booked_session_scope, has_booked_session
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


class CancelSessionBody(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class JoinSessionBody(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    role: Literal["teacher", "student"] | None = None
    teacher_code: str | None = None
    use_free_demo: bool = False


async def _teacher_code_ok(
    db: AsyncSession, code: str | None, tutor: TutorProfile | None = None, *, managed: bool = False
) -> bool:
    raw = (code or "").strip()
    if not raw:
        return False
    if raw == (settings.classroom_teacher_code or "").strip():
        return True
    if tutor and (tutor.classroom_password or "").strip() == raw:
        return True
    if managed:
        return False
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


def _check_student_window(session: LiveClassSession) -> None:
    if session.status != "scheduled":
        return
    start = session.scheduled_start
    if start is None:
        raise HTTPException(status_code=409, detail="Class has not started yet")
    if start.tzinfo is None:
        start = start.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) < start - timedelta(minutes=1):
        raise HTTPException(status_code=409, detail="Join opens 1 minute before class")


def _session_out(s: LiveClassSession, org_name: str | None = None, join_count: int = 0) -> dict:
    join_url = None
    if settings.livekit_enabled and s.status in ("scheduled", "live") and (s.delivery_mode or "online") == "online":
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


async def _school_attendee(db: AsyncSession, user: User, session: LiveClassSession) -> bool:
    return bool(await db.scalar(select(LiveClassSession.id).where(
        LiveClassSession.id == session.id, school_attendee_scope(user),
    )))


async def _require_school_host(db: AsyncSession, user: User | None, org_id: int, group_id: int | None) -> None:
    if not user or not await school_host(db, user, org_id, group_id):
        raise HTTPException(status_code=403, detail="Only the assigned teacher or school management can host this class")


async def _tutor_for_user(db: AsyncSession, user: User) -> TutorProfile | None:
    return (
        await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))
    ).scalar_one_or_none()


async def _platform_settings(db: AsyncSession) -> PlatformHrSettings:
    row = await db.get(PlatformHrSettings, 1)
    if row is None:
        row = PlatformHrSettings(id=1)
        db.add(row)
        await db.flush()
    return row


async def _demo_count(db: AsyncSession, email: str, tutor_profile_id: int | None, *, current: bool = False) -> int:
    stmt = select(LiveClassDemoRedemption.id).where(
        LiveClassDemoRedemption.email == email.lower()
    )
    if tutor_profile_id is not None:
        stmt = stmt.where(LiveClassDemoRedemption.tutor_profile_id == tutor_profile_id)
    if current:
        # A MySQL REPEATABLE READ transaction may have started before another
        # request redeemed a demo. Read current rows after obtaining the tutor lock.
        return len((await db.scalars(stmt.with_for_update())).all())
    return int((await db.scalar(select(func.count()).select_from(stmt.subquery()))) or 0)


async def _redeemed_session(db: AsyncSession, session_id: int, email: str, *, current: bool = False) -> bool:
    stmt = select(LiveClassDemoRedemption.id).where(
        LiveClassDemoRedemption.session_id == session_id,
        LiveClassDemoRedemption.email == email.lower(),
    ).limit(1)
    return bool(await db.scalar(stmt.with_for_update() if current else stmt))


async def _assert_student_join_access(
    db: AsyncSession,
    *,
    user: User,
    session: LiveClassSession,
    use_free_demo: bool,
) -> str:
    """Return access_via: paid | demo | member | staff."""
    if session.organisation_id:
        if await school_host(db, user, session.organisation_id, session.class_group_id):
            access = "staff"
        elif await _school_attendee(db, user, session):
            access = "member"
        else:
            raise HTTPException(status_code=403, detail="Not a member of this class")
        _check_student_window(session)
        return access
    if session.tutor_profile_id:
        _check_student_window(session)
        tutor = await db.get(TutorProfile, session.tutor_profile_id, with_for_update=use_free_demo)
        if tutor and tutor.user_id == user.id:
            return "staff"
        if await has_booked_session(db, user, session.id):
            return "paid"
        # A reconnect, retry after timeout, or browser fallback for this same
        # occurrence must not require (or spend) another demo.
        if await _redeemed_session(db, session.id, user.email or "", current=use_free_demo):
            return "demo"
        settings_row = await _platform_settings(db)
        max_demos = tutor.max_free_demos if tutor and tutor.max_free_demos is not None else settings_row.max_free_demos_per_email
        used = await _demo_count(db, user.email or "", session.tutor_profile_id, current=use_free_demo)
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
    raise HTTPException(status_code=403, detail="No class membership")


async def _session_recipients(db: AsyncSession, session: LiveClassSession) -> set[int]:
    if session.organisation_id:
        return await school_recipients(db, session)
    if session.tutor_profile_id:
        return await booked_session_recipients(db, session.id)
    return set()


async def _queue_session_started(db: AsyncSession, session: LiveClassSession) -> Callable | None:
    """Persist inbox rows in the transition transaction; deliver push only after commit."""
    user_ids = await _session_recipients(db, session)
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
        return partial(send_expo_push,
            tokens=list(tokens),
            title="Live class started",
            body=session.title,
            data={
                "kind": "live_class_started",
                "session_id": session.id,
                "class_group_id": session.class_group_id,
                "offering_id": session.offering_id,
                "room_name": session.room_name,
            },
        )
    return None


async def _mark_live_attendance(db: AsyncSession, session: LiveClassSession, user: User | None) -> None:
    if not session.class_group_id or user is None:
        return
    students = (await db.scalars(active_roster(session.organisation_id, session.class_group_id)
                                 .where(pupil_or_guardian(user)))).all()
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

        # A managed room reached through the browser lobby follows the same
        # session status, ownership and payment rules as a mobile session link.
        lookup = (LiveClassSession.id == payload.session_id if payload.session_id is not None
                  else LiveClassSession.room_name == _slug_room(payload.room))
        session = await db.scalar(select(LiveClassSession).where(lookup).with_for_update())
        if payload.session_id is not None and session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        if session is not None:
            if session.status not in ("scheduled", "live"):
                raise HTTPException(status_code=409, detail=f"Session {session.status}")
            if (session.delivery_mode or "online") != "online":
                raise HTTPException(status_code=409, detail="This class is in-school only")

        is_teacher = payload.role == "teacher"
        if is_teacher and session and session.organisation_id:
            await _require_school_host(db, user, session.organisation_id, session.class_group_id)
            await require_online_classes(db, await db.get(Organisation, session.organisation_id))
        elif is_teacher:
            tutor = await _tutor_for_user(db, user) if user else None
            tutor_ok = bool(tutor and session and session.tutor_profile_id == tutor.id)
            tutor_start_ok = bool(tutor and not session)  # ad-hoc tutor lobby
            code_tutor = await db.get(TutorProfile, session.tutor_profile_id) if session and session.tutor_profile_id else None
            code_ok = await _teacher_code_ok(db, payload.teacher_code, code_tutor if session else tutor, managed=bool(session))
            if not tutor_ok and not tutor_start_ok and not code_ok:
                raise HTTPException(status_code=403, detail="Invalid teacher code")

        access_via = "staff" if session and is_teacher else None
        if session and payload.role == "student":
            if user is None:
                raise HTTPException(status_code=401, detail="Sign in required")
            access_via = await _assert_student_join_access(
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
                    access_via=access_via,
                )
            )
            deliver = None
            if session.status == "scheduled" and is_teacher:
                session.status = "live"
                session.started_at = datetime.now(timezone.utc)
                deliver = await _queue_session_started(db, session)
            if not is_teacher:
                await _mark_live_attendance(db, session, user)
            await db.commit()
            if deliver:
                deliver()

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
            "access_via": access_via,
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
                        LiveClassSession.status.in_(("scheduled", "live", "cancelled")),
                    )
                    .order_by(LiveClassSession.scheduled_start.asc())
                    .with_for_update()
                )
            ).scalars().all()
            cancelled_today = False
            for row in candidates:
                if row.status == "live":
                    session = row
                    break
                start = row.scheduled_start
                day = (start.astimezone(timezone.utc) if start and start.tzinfo else start)
                if day and day.date() == today:
                    if row.status == "cancelled":
                        cancelled_today = True
                        continue
                    session = row
                    break
            if session is None and cancelled_today:
                raise HTTPException(status_code=409, detail="Today's class occurrence was cancelled")
            if session is None:
                # Closest upcoming / same-day fallback
                session = next((r for r in candidates if r.status == "scheduled"), None)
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

        already_live = session is not None and session.status == "live"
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
            if not already_live:
                session.started_at = now
            if not session.scheduled_start:
                session.scheduled_start = now
            if offering is not None:
                session.offering_id = offering.id

        deliver = None if already_live else await _queue_session_started(db, session)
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
        if deliver:
            deliver()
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

    @router.get("/school/host-classes")
    async def school_host_classes(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        await require_online_classes(db, org)
        stmt = select(ClassGroup).where(ClassGroup.organisation_id == org.id, ClassGroup.status == "Active")
        if user.global_role != GlobalRole.platform_admin and not any(
            m.organisation_id == org.id and m.role in (MembershipRole.school_manager, MembershipRole.school_admin)
            for m in user.memberships
        ):
            stmt = stmt.where(ClassGroup.teacher_user_id == user.id)
        rows = (await db.scalars(stmt.order_by(ClassGroup.name, ClassGroup.id))).all()
        return {"organisation_id": org.id, "classes": [{"id": c.id, "name": c.name} for c in rows]}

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
            .where(LiveClassSession.organisation_id == org.id, school_host_scope(user))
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
        host_scope: Literal["teacher", "tutor"] | None = None,
        organisation_id: int | None = None,
        class_id: int | None = None,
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
        stmt = select(LiveClassSession).where(visible, LiveClassSession.delivery_mode == "online")
        if host_scope == "teacher":
            org = await _org_for_staff(db, user, organisation_id)
            await require_online_classes(db, org)
            stmt = stmt.where(LiveClassSession.organisation_id == org.id, school_host_scope(user))
        elif host_scope == "tutor":
            tutor = await _tutor_for_user(db, user)
            if not tutor:
                raise HTTPException(status_code=403, detail="Tutor profile required")
            stmt = stmt.where(LiveClassSession.organisation_id.is_(None), LiveClassSession.tutor_profile_id == tutor.id)
        elif user.global_role != GlobalRole.platform_admin:
            tutor = await _tutor_for_user(db, user)
            tutor_clauses = [booked_session_scope(user)]
            if tutor:
                tutor_clauses.append(LiveClassSession.tutor_profile_id == tutor.id)
            stmt = stmt.where(or_(school_host_scope(user), school_attendee_scope(user),
                                  LiveClassSession.organisation_id.is_(None) & or_(*tutor_clauses)))
        if class_id is not None:
            if host_scope == "teacher":
                stmt = stmt.where(LiveClassSession.class_group_id == class_id)
            elif host_scope == "tutor":
                stmt = stmt.where(LiveClassSession.offering_id == class_id)
            else:
                stmt = stmt.where(or_(LiveClassSession.class_group_id == class_id, LiveClassSession.offering_id == class_id))
        rows = (await db.scalars(stmt.order_by(LiveClassSession.created_at.desc()).limit(limit))).all()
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
            await _require_school_host(db, user, org.id, cg.id)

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
        deliver = await _queue_session_started(db, session) if start_now else None
        await db.commit()
        if deliver:
            deliver()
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
            await school_host(db, user, session.organisation_id, session.class_group_id)
            or user.global_role == GlobalRole.platform_admin
            or (not session.organisation_id and tutor and session.tutor_profile_id == tutor.id)
            or (session.class_group_id is None and session.organisation_id and await _school_attendee(db, user, session))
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
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id).with_for_update())
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        tutor = await _tutor_for_user(db, user)
        if session.organisation_id:
            await _require_school_host(db, user, session.organisation_id, session.class_group_id)
            await require_online_classes(db, await db.get(Organisation, session.organisation_id))
        elif not (tutor and session.tutor_profile_id == tutor.id) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Forbidden")
        if session.status not in ("scheduled", "live"):
            raise HTTPException(status_code=409, detail=f"Session {session.status}")
        if (session.delivery_mode or "online") != "online":
            raise HTTPException(status_code=409, detail="In-school classes have no LiveKit room")
        deliver = None
        if session.status == "scheduled":
            session.status = "live"
            session.started_at = datetime.now(timezone.utc)
            deliver = await _queue_session_started(db, session)
        await db.commit()
        if deliver:
            deliver()
        await db.refresh(session)
        org_name = None
        if session.organisation_id:
            org = await db.get(Organisation, session.organisation_id)
            org_name = org.name if org else None
        return _session_out(session, org_name)

    @router.post("/sessions/{session_id}/cancel")
    async def cancel_session(
        session_id: int,
        payload: CancelSessionBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        reason = payload.reason.strip()
        if not reason:
            raise HTTPException(status_code=422, detail="A cancellation reason is required")
        # Match the owning tutor in the query: no offering-wide writes, and
        # neither another tutor nor a parent can act on a guessed occurrence.
        session = await db.scalar(
            select(LiveClassSession)
            .join(TutorProfile, TutorProfile.id == LiveClassSession.tutor_profile_id)
            .where(LiveClassSession.id == session_id, TutorProfile.user_id == user.id)
            .with_for_update()
        )
        if session is None:
            raise HTTPException(status_code=404, detail="Tutor session not found")
        if session.status == "cancelled":
            return {"id": session.id, "status": "cancelled", "notified": 0}
        if session.status != "scheduled":
            raise HTTPException(status_code=409, detail="Only scheduled sessions can be cancelled")
        session.status = "cancelled"
        title = "Class occurrence cancelled"
        body = f"{session.title}: {reason}"[:500]
        recipients = await _session_recipients(db, session) if session.offering_id else set()
        for uid in recipients:
            db.add(AppNotification(user_id=uid, title=title, body=body, kind="class_cancelled", read=False))
        tokens = (await db.scalars(select(DevicePushToken.token).where(DevicePushToken.user_id.in_(recipients)))).all()
        offering_id = session.offering_id
        await db.commit()
        if tokens:
            send_expo_push(tokens=list(tokens), title=title, body=body,
                           data={"kind": "class_cancelled", "session_id": session_id, "offering_id": offering_id})
        return {"id": session_id, "status": "cancelled", "notified": len(recipients)}

    @router.post("/sessions/{session_id}/end")
    async def end_session(
        session_id: int,
        payload: EndSessionBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id).with_for_update())
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        tutor = await _tutor_for_user(db, user)
        if session.organisation_id:
            await _require_school_host(db, user, session.organisation_id, session.class_group_id)
        elif not (tutor and session.tutor_profile_id == tutor.id) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Forbidden")
        body = payload or EndSessionBody()
        if session.status == "cancelled":
            raise HTTPException(status_code=409, detail="Session cancelled")
        was_ended = session.status == "ended"
        session.status = "ended"
        if not was_ended:
            session.ended_at = datetime.now(timezone.utc)
        notified = 0
        deliver = None
        if body.emergency and not was_ended and (session.offering_id or session.class_group_id):
            reason = (body.reason or "Class ended early — emergency.").strip()
            user_ids = await _session_recipients(db, session)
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
                deliver = partial(send_expo_push,
                    tokens=list(tokens),
                    title="Live class ended",
                    body=f"{session.title}: {reason[:120]}",
                    data={"kind": "class_emergency", "session_id": session.id, "offering_id": session.offering_id},
                )
        await db.commit()
        if deliver:
            deliver()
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
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id).with_for_update())
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        if session.status not in ("scheduled", "live"):
            raise HTTPException(status_code=409, detail=f"Session {session.status}")
        if (session.delivery_mode or "online") != "online":
            raise HTTPException(status_code=409, detail="This class is in-school only")

        staff = await school_host(db, user, session.organisation_id, session.class_group_id)
        tutor = await _tutor_for_user(db, user)
        tutor_host = bool(not session.organisation_id and tutor and session.tutor_profile_id == tutor.id)
        platform_admin = user.global_role == GlobalRole.platform_admin
        role: Literal["teacher", "student"] = payload.role or (
            "teacher" if staff or tutor_host or platform_admin else "student"
        )
        if role == "teacher" and not staff and not tutor_host and not platform_admin:
            if session.organisation_id:
                raise HTTPException(status_code=403, detail="Not authorized to host this class")
            code_tutor = await db.get(TutorProfile, session.tutor_profile_id) if session.tutor_profile_id else None
            code_ok = await _teacher_code_ok(db, payload.teacher_code, code_tutor, managed=True)
            if not code_ok:
                raise HTTPException(status_code=403, detail="Teacher role requires staff/tutor or teacher code")
        if session.organisation_id and role == "teacher":
            org = await db.get(Organisation, session.organisation_id)
            if org:
                await require_online_classes(db, org)

        access_via = "staff"
        if role == "student":
            access_via = await _assert_student_join_access(
                db, user=user, session=session, use_free_demo=payload.use_free_demo
            )

        display = (payload.display_name or user.full_name or user.email).strip()
        identity = f"{role}-{user.id}-{session.id}"[:64]
        token = _mint_token(identity=identity, name=display, room=session.room_name, is_teacher=role == "teacher")

        deliver = None
        if session.status == "scheduled" and role == "teacher":
            session.status = "live"
            session.started_at = datetime.now(timezone.utc)
            deliver = await _queue_session_started(db, session)

        db.add(
            LiveClassJoin(
                session_id=session.id,
                user_id=user.id,
                display_name=display,
                role=role,
                access_via=access_via,
            )
        )
        if role == "student":
            await _mark_live_attendance(db, session, user)
        await db.commit()
        if deliver:
            deliver()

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
        is_tutor_room = not session.organisation_id and session.tutor_profile_id is not None
        demos_max = int(settings_row.max_free_demos_per_email or 0) if is_tutor_room else 0
        demos_used = 0
        paid = False
        redeemed = False
        host = await school_host(db, user, session.organisation_id, session.class_group_id)
        if is_tutor_room:
            tutor = await db.get(TutorProfile, session.tutor_profile_id)
            if tutor and tutor.max_free_demos is not None:
                demos_max = int(tutor.max_free_demos)
            demos_used = await _demo_count(db, user.email or "", session.tutor_profile_id)
            paid = await has_booked_session(db, user, session.id)
            host = bool(tutor and tutor.user_id == user.id)
            redeemed = await _redeemed_session(db, session.id, user.email or "")
        else:
            paid = host or await _school_attendee(db, user, session)
        return {
            "session_id": session.id,
            "paid": paid,
            "demos_used": demos_used,
            "demos_max": demos_max,
            "demos_remaining": max(0, demos_max - demos_used),
            "can_join": session.status in ("scheduled", "live") and (paid or redeemed or host or demos_used < demos_max),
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
