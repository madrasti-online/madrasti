from datetime import date, datetime, timedelta, timezone
from typing import Literal
from urllib.parse import quote, urlencode

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, get_current_user_optional
from app.db.session import get_db
from app.models import (
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    Enrollment,
    GlobalRole,
    LiveClassJoin,
    LiveClassSession,
    MembershipRole,
    Organisation,
    StudentProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module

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


class SessionBody(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    room_name: str | None = Field(default=None, max_length=64)
    class_group_id: int | None = None
    host_name: str | None = Field(default=None, max_length=200)
    scheduled_start: datetime | None = None
    start_now: bool = False


class JoinSessionBody(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    role: Literal["teacher", "student"] | None = None
    teacher_code: str | None = None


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
    token = (
        api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name(name)
        .with_grants(grants)
        .with_ttl(timedelta(hours=4))
    )
    return token.to_jwt()


def _slug_room(raw: str) -> str:
    room = "".join(ch if ch.isalnum() or ch in "-_" else "-" for ch in raw.strip())[:64]
    return room.strip("-_") or "demo-class"


def _session_out(s: LiveClassSession, org_name: str | None = None, join_count: int = 0) -> dict:
    join_url = None
    if settings.livekit_enabled and s.status != "ended":
        join_url = f"{settings.classroom_web_url.rstrip('/')}/room/{quote(s.room_name)}"
    return {
        "id": s.id,
        "organisation_id": s.organisation_id,
        "school_name": org_name,
        "title": s.title,
        "room_name": s.room_name,
        "class_group_id": s.class_group_id,
        "host_name": s.host_name,
        "status": s.status,
        "provider": s.provider,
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


def _is_staff(user: User, org_id: int) -> bool:
    if user.global_role == GlobalRole.platform_admin:
        return True
    return any(
        m.organisation_id == org_id and m.role in STAFF_ROLES for m in (user.memberships or [])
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

        is_teacher = payload.role == "teacher"
        if is_teacher:
            staff_ok = bool(user and session and _is_staff(user, session.organisation_id))
            code_ok = (payload.teacher_code or "").strip() == (settings.classroom_teacher_code or "").strip()
            if not staff_ok and not code_ok:
                raise HTTPException(status_code=403, detail="Invalid teacher code")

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

    @router.get("/sessions")
    async def list_sessions(
        organisation_id: int | None = None,
        status: str | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_staff(db, user, organisation_id)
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
        """Sessions visible to signed-in parents/staff (own orgs)."""
        org_ids: set[int] = set()
        if user.global_role == GlobalRole.platform_admin:
            rows = (
                await db.execute(
                    select(LiveClassSession)
                    .where(LiveClassSession.status.in_(("scheduled", "live")))
                    .order_by(LiveClassSession.created_at.desc())
                    .limit(limit)
                )
            ).scalars().all()
        else:
            org_ids = {m.organisation_id for m in (user.memberships or [])}
            if not org_ids:
                return []
            rows = (
                await db.execute(
                    select(LiveClassSession)
                    .where(
                        LiveClassSession.organisation_id.in_(org_ids),
                        LiveClassSession.status.in_(("scheduled", "live")),
                    )
                    .order_by(LiveClassSession.created_at.desc())
                    .limit(limit)
                )
            ).scalars().all()
        orgs = {
            o.id: o.name
            for o in (
                await db.execute(
                    select(Organisation).where(Organisation.id.in_({r.organisation_id for r in rows} or {-1}))
                )
            ).scalars().all()
        }
        return [_session_out(s, orgs.get(s.organisation_id)) for s in rows]

    @router.post("/sessions", status_code=201)
    async def create_session(
        payload: SessionBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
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
        session = LiveClassSession(
            organisation_id=org.id,
            title=payload.title.strip(),
            room_name=room,
            class_group_id=payload.class_group_id,
            host_user_id=user.id,
            host_name=payload.host_name or user.full_name or user.email,
            status="live" if payload.start_now else "scheduled",
            scheduled_start=payload.scheduled_start or now,
            started_at=now if payload.start_now else None,
        )
        db.add(session)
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
        if not _is_staff(user, session.organisation_id) and user.global_role != GlobalRole.platform_admin:
            member = any(m.organisation_id == session.organisation_id for m in (user.memberships or []))
            if not member:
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
        await _org_for_staff(db, user, session.organisation_id)
        if session.status == "ended":
            raise HTTPException(status_code=409, detail="Session ended")
        session.status = "live"
        session.started_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(session)
        org = (
            await db.execute(select(Organisation).where(Organisation.id == session.organisation_id))
        ).scalar_one()
        return _session_out(session, org.name)

    @router.post("/sessions/{session_id}/end")
    async def end_session(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        session = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.id == session_id))
        ).scalar_one_or_none()
        if session is None:
            raise HTTPException(status_code=404, detail="Session not found")
        await _org_for_staff(db, user, session.organisation_id)
        session.status = "ended"
        session.ended_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(session)
        org = (
            await db.execute(select(Organisation).where(Organisation.id == session.organisation_id))
        ).scalar_one()
        return _session_out(session, org.name)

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

        staff = _is_staff(user, session.organisation_id)
        member = any(m.organisation_id == session.organisation_id for m in (user.memberships or []))
        if not staff and not member and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Not a member of this school")

        role: Literal["teacher", "student"] = payload.role or ("teacher" if staff else "student")
        if role == "teacher" and not staff:
            code_ok = (payload.teacher_code or "").strip() == (settings.classroom_teacher_code or "").strip()
            if not code_ok:
                raise HTTPException(status_code=403, detail="Teacher role requires staff membership or teacher code")

        display = (payload.display_name or user.full_name or user.email).strip()
        identity = f"{role}-{user.id}-{session.id}"[:64]
        token = _mint_token(identity=identity, name=display, room=session.room_name, is_teacher=role == "teacher")

        if session.status == "scheduled" and role == "teacher":
            session.status = "live"
            session.started_at = datetime.now(timezone.utc)

        db.add(
            LiveClassJoin(
                session_id=session.id,
                user_id=user.id,
                display_name=display,
                role=role,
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
