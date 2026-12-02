from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LiveClassSession(Base):
    """Scheduled / live online class backed by a LiveKit room."""

    __tablename__ = "live_class_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    tutor_profile_id: Mapped[int | None] = mapped_column(ForeignKey("tutor_profiles.id"), nullable=True, index=True)
    offering_id: Mapped[int | None] = mapped_column(ForeignKey("tutor_offerings.id"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200))
    room_name: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    class_group_id: Mapped[int | None] = mapped_column(ForeignKey("class_groups.id"), nullable=True, index=True)
    host_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    host_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # online | in_school — only online uses LiveKit
    delivery_mode: Mapped[str] = mapped_column(String(32), default="online")
    status: Mapped[str] = mapped_column(String(32), default="scheduled")  # scheduled | live | ended
    provider: Mapped[str] = mapped_column(String(32), default="livekit")
    recording_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LiveClassJoin(Base):
    __tablename__ = "live_class_joins"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("live_class_sessions.id"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    display_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[str] = mapped_column(String(32), default="student")  # teacher | student
    access_via: Mapped[str | None] = mapped_column(String(32), nullable=True)  # paid | demo | staff | member
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LiveClassDemoRedemption(Base):
    """Free demo joins counted per email (and optional tutor)."""

    __tablename__ = "live_class_demo_redemptions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    tutor_profile_id: Mapped[int | None] = mapped_column(ForeignKey("tutor_profiles.id"), nullable=True, index=True)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("live_class_sessions.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
