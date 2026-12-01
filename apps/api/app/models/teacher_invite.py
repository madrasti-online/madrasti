from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TeacherInvite(Base):
    """School invites a teacher by email — no password create, no TutorProfile."""

    __tablename__ = "teacher_invites"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    teacher_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # teacher | assistant | school_manager | accountant | school_admin
    role: Mapped[str] = mapped_column(String(32), default="teacher")
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    short_code: Mapped[str | None] = mapped_column(String(16), unique=True, index=True, nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending")
    invited_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
