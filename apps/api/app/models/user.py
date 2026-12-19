import enum
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class GlobalRole(str, enum.Enum):
    platform_admin = "platform_admin"
    user = "user"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    # Child logins use a username. Parent, staff and tutor accounts sign in with email.
    username: Mapped[str | None] = mapped_column(String(32), unique=True, index=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(200))
    preferred_language: Mapped[str] = mapped_column(String(8), default="en")
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    global_role: Mapped[GlobalRole] = mapped_column(
        Enum(GlobalRole), default=GlobalRole.user, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # parent | adult_learner | child. Null until backfill or onboarding.
    account_kind: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # JSON list: school | self_study | quran | tutor_student
    active_journeys_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    parent_pin_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    memberships = relationship("Membership", back_populates="user")
    tutor_profile = relationship("TutorProfile", back_populates="user", uselist=False)


class AccountDocument(Base):
    """Private object reference, not a public media URL. Each owner has one file per role/slot."""
    __tablename__ = "account_documents"
    __table_args__ = (UniqueConstraint("user_id", "role", "kind", name="uq_account_document_slot"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(12))
    kind: Mapped[str] = mapped_column(String(32))
    name: Mapped[str] = mapped_column(String(200))
    storage_key: Mapped[str] = mapped_column(String(64))
    media_type: Mapped[str] = mapped_column(String(64))
