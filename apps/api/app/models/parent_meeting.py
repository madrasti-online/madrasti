from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ParentMeeting(Base):
    """Parents' evening invite — teacher picks slot; parent Confirm/Decline."""

    __tablename__ = "parent_meetings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    teacher_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    parent_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    parent_email: Mapped[str] = mapped_column(String(255), index=True)
    child_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    child_student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    # at_school | online | in_person
    format: Mapped[str] = mapped_column(String(32), default="at_school")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    online_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Pending | Confirmed | Declined | Cancelled
    status: Mapped[str] = mapped_column(String(32), default="Pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
