from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class FamilyChild(Base):
    """One child owned by a parent. School records and tutor bookings point here."""

    __tablename__ = "family_children"
    __table_args__ = (UniqueConstraint("user_id", name="uq_family_child_user"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    parent_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    pin_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class KidsModeRequest(Base):
    """A child phone asks the parent to approve kids mode."""

    __tablename__ = "kids_mode_requests"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    parent_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    family_child_id: Mapped[int] = mapped_column(ForeignKey("family_children.id"), index=True)
    poll_token_hash: Mapped[str] = mapped_column(String(255))
    device_label: Mapped[str] = mapped_column(String(120), default="Phone")
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
