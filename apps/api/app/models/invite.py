from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SchoolInvite(Base):
    """Invite a school to register or claim a free listing."""

    __tablename__ = "school_invites"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    short_code: Mapped[str | None] = mapped_column(String(16), unique=True, index=True, nullable=True)
    purpose: Mapped[str] = mapped_column(String(32), default="register")  # register | claim
    listing_id: Mapped[int | None] = mapped_column(Integer, nullable=True)  # organisations.id when purpose=claim
    school_name_hint: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    template_key: Mapped[str | None] = mapped_column(String(64), nullable=True)  # later: email templates
    status: Mapped[str] = mapped_column(String(32), default="pending")  # pending|accepted|revoked|expired
    invited_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    organisation_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
