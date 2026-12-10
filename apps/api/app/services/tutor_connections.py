"""Verified SFU presence. A token request is never proof a participant connected."""
import asyncio
import hashlib
import hmac
import logging
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import DateTime, ForeignKey, String, case, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import settings
from app.db.base import Base
from app.models import LiveClassSession as Room

log = logging.getLogger(__name__)
PREFIX = "mda1-"
BATCH = 256


class TutorParticipantConnection(Base):
    """Pending, bounded verification work or durable first ACTIVE connection (never both)."""
    __tablename__ = "tutor_participant_connections"
    session_id: Mapped[int] = mapped_column(ForeignKey("live_class_sessions.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(12), primary_key=True)
    identity: Mapped[str] = mapped_column(String(48), unique=True)
    connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    probe_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    probe_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)


def identity(session_id, user_id, role):
    msg = f"tutor-attendance-v1:{session_id}:{user_id}:{role}".encode()
    return PREFIX + hmac.new(settings.livekit_api_secret.encode(), msg, hashlib.sha256).hexdigest()[:40]


async def account_identity(db, row, user, role, fallback, ttl=None):
    if not row or row.organisation_id or not row.tutor_profile_id:
        return fallback
    if user:
        from app.services.tutor_occurrences import utcnow
        now = utcnow()
        subject = identity(row.id, user.id, role)
        values = dict(session_id=row.id, user_id=user.id, role=role, identity=subject, probe_after=now,
                      probe_until=now + (ttl or timedelta(hours=4)), connected_at=None)
        table = TutorParticipantConnection.__table__
        # A reissued credential restarts unconfirmed work but does not erase
        # a confirmed connection. No external service is contacted on join.
        refresh = {k: case((table.c.connected_at.is_(None), values[k]), else_=None)
                   for k in ("probe_after", "probe_until")}
        if db.bind.dialect.name == "sqlite":
            from sqlalchemy.dialects.sqlite import insert
            stmt = insert(table).values(**values).on_conflict_do_update(
                index_elements=[table.c.session_id, table.c.user_id, table.c.role], set_={**refresh, "identity": subject})
        else:
            from sqlalchemy.dialects.mysql import insert
            stmt = insert(table).values(**values).on_duplicate_key_update(**refresh, identity=subject)
        try:
            async with db.begin_nested():
                await db.execute(stmt)
        except SQLAlchemyError:
            # Missing/temporarily unavailable evidence table is not an admission failure.
            log.warning("Tutor connection evidence could not be queued")
        return subject
    # Never allow a caller-selected identity in a managed tutor room.
    from uuid import uuid4
    return f"guest-{uuid4().hex}"


def server():
    from aiohttp import ClientTimeout
    from livekit import api
    return api.LiveKitAPI(settings.livekit_url, settings.livekit_api_key, settings.livekit_api_secret,
                          timeout=ClientTimeout(total=3))


def verify(token):
    from livekit import api
    from jwt import InvalidTokenError
    if not settings.livekit_enabled or not token or len(token) > 16000:
        raise HTTPException(401, "Valid classroom credential required")
    try:
        claims = api.TokenVerifier(settings.livekit_api_key, settings.livekit_api_secret,
                                   leeway=timedelta(0)).verify(token)
    except (InvalidTokenError, TypeError, ValueError, AttributeError):
        raise HTTPException(401, "Invalid classroom credential") from None
    if not claims.video.room_join or not claims.video.room or not claims.identity.startswith(PREFIX):
        raise HTTPException(403, "Managed tutor room credential required")
    return claims.video.room, claims.identity


async def record(db, row, active, bindings):
    from livekit import api
    from app.services import tutor_occurrences as policy

    offering, facts = await policy.details(db, row)
    now = policy.utcnow()
    planned, opens, _, _ = policy.window(row, offering, facts, now)
    ends = [dt for dt in (planned, policy.utc(row.ended_at)) if dt]
    saved = set()
    for participant in active:
        pair = bindings.get(participant.identity)
        if not pair or participant.state != api.ParticipantInfo.ACTIVE:
            continue
        # joined_at is the SFU's timestamp, not a client assertion.
        timestamp = getattr(participant, "joined_at_ms", 0) / 1000 or participant.joined_at
        at = datetime.fromtimestamp(timestamp, timezone.utc) if timestamp else now
        if (row.status == "cancelled" and not row.ended_at) or (opens and at < opens) or (ends and at >= min(ends)):
            continue
        C = TutorParticipantConnection
        stmt = update(C).where(C.session_id == row.id, C.user_id == pair[0], C.role == pair[1],
                               C.identity == participant.identity, C.connected_at.is_(None))
        changed = await db.execute(stmt.values(connected_at=at, probe_after=None, probe_until=None))
        if changed.rowcount or await db.scalar(select(C.connected_at).where(C.session_id == row.id,
                                                C.identity == participant.identity)):
            saved.add(pair)
    return saved


async def confirm(db, token):
    from aiohttp import ClientError
    from livekit import api
    room, subject = verify(token)
    C = TutorParticipantConnection
    binding = await db.scalar(select(C).join(Room).where(C.identity == subject, Room.room_name == room,
                               Room.organisation_id.is_(None), Room.tutor_profile_id.is_not(None)))
    if binding is None:
        raise HTTPException(403, "No admission for this room and account")
    if binding.connected_at:
        return True
    pair, rid = (binding.user_id, binding.role), binding.session_id
    await db.commit()  # release the DB connection before calling the external SFU
    # This route is separate from admission. No SFU lookup blocks issuing a room token.
    try:
        async with server() as client:
            participant = await client.room.get_participant(api.RoomParticipantIdentity(room=room, identity=subject))
    except api.TwirpError as exc:
        if exc.code == "not_found":
            return False  # SFU not active yet; client/observer may retry.
        raise HTTPException(503, "Connection verification temporarily unavailable") from None
    except (OSError, TimeoutError, ClientError):
        raise HTTPException(503, "Connection verification temporarily unavailable") from None
    row = await db.get(Room, rid, populate_existing=True)
    if not row or row.room_name != room or row.organisation_id or not row.tutor_profile_id:
        raise HTTPException(403, "Tutor room not found")
    saved = await record(db, row, [participant], {subject: pair})
    await db.commit()
    return pair in saved


async def reconcile(session_factory):
    """Reserve bounded indexed work across workers, and release DB locks before any SFU I/O."""
    from livekit import api
    from app.services import tutor_occurrences as policy
    now, C = policy.utcnow(), TutorParticipantConnection
    rooms = {}
    async with session_factory.begin() as db:
        rows = (await db.scalars(select(C).where(C.probe_after <= now)
                                 .order_by(C.probe_after, C.session_id, C.user_id, C.role)
                                 .limit(BATCH).with_for_update())).all()
        names_by_id = dict((await db.execute(select(Room.id, Room.room_name).where(
            Room.id.in_({b.session_id for b in rows}), Room.tutor_profile_id.is_not(None),
            Room.organisation_id.is_(None)))).all()) if rows else {}
        for binding in rows:
            name = names_by_id.get(binding.session_id)
            if not name or policy.utc(binding.probe_until) <= now:
                # Admission history remains in live_class_joins; don't retain dead queue entries.
                await db.delete(binding)
                continue
            binding.probe_after = min(now + timedelta(seconds=15), policy.utc(binding.probe_until))
            rid, bindings = rooms.setdefault(name, (binding.session_id, {}))
            bindings[binding.identity] = (binding.user_id, binding.role)
    if rooms:
        async with server() as client:
            async def visit(name):
                rid, bindings = rooms[name]
                try:
                    response = await client.room.list_participants(api.ListParticipantsRequest(room=name))
                except api.TwirpError as exc:
                    if exc.code == "not_found":
                        return
                    raise
                async with session_factory.begin() as db:
                    row = await db.get(Room, rid)
                    if row and row.room_name == name and row.tutor_profile_id and not row.organisation_id:
                        await record(db, row, response.participants, bindings)
            names = list(rooms)
            failure = None
            for offset in range(0, len(names), 100):
                active = await client.room.list_rooms(api.ListRoomsRequest(names=names[offset:offset+100]))
                targets = [r.name for r in active.rooms if r.name in rooms]
                for i in range(0, len(targets), 6):
                    results = await asyncio.gather(*(visit(n) for n in targets[i:i+6]), return_exceptions=True)
                    failure = next((r for r in results if isinstance(r, Exception)), failure)
            if failure:
                raise failure
    return len(rows)


async def observer(session_factory):
    """A failed/outdated poll never marks anyone absent and never interrupts a classroom."""
    failing = False
    while True:
        try:
            claimed = await reconcile(session_factory)
            failing = False
        except Exception:  # no room names, participant names, tokens or SDK response bodies in logs
            if not failing:
                log.warning("Tutor classroom connection observer temporarily unavailable")
            failing = True
        await asyncio.sleep(20 if failing else 1 if claimed == BATCH else 5)
