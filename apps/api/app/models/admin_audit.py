from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AdminAuditLog(Base):
    """One row per change made by a platform admin (written by the audit middleware)."""

    __tablename__ = "admin_audit_log"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    actor_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    method: Mapped[str] = mapped_column(String(8))
    path: Mapped[str] = mapped_column(String(500))
    action: Mapped[str] = mapped_column(String(80), index=True)
    summary: Mapped[str] = mapped_column(String(500))
    target_type: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    target_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    status_code: Mapped[int] = mapped_column(Integer, default=200)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class OrganisationSuspension(Base):
    """A suspended school: tools, parent/student apps and the public listing are switched off."""

    __tablename__ = "organisation_suspensions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), unique=True, index=True)
    reason: Mapped[str] = mapped_column(String(500))
    was_listed: Mapped[bool] = mapped_column(Boolean, default=True)
    suspended_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    suspended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
