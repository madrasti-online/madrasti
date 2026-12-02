from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, Numeric, String, Text, func  # noqa: F401 — Integer used by RiskFlag
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TutorOffering(Base):
    """Tutor-owned class / 1:1 offering (independent of school ClassGroup)."""

    __tablename__ = "tutor_offerings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    level: Mapped[str | None] = mapped_column(String(64), nullable=True)
    mode: Mapped[str] = mapped_column(String(32), default="online")  # online | in_person | hybrid
    price_gbp: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    schedule: Mapped[str | None] = mapped_column(String(255), nullable=True)
    start_time: Mapped[str | None] = mapped_column(String(8), nullable=True)  # HH:MM
    end_time: Mapped[str | None] = mapped_column(String(8), nullable=True)
    days_of_week: Mapped[str | None] = mapped_column(String(64), nullable=True)  # Mon,Wed,Fri
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="Live")  # Live | Draft | Archived
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorBooking(Base):
    __tablename__ = "tutor_bookings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    offering_id: Mapped[int] = mapped_column(ForeignKey("tutor_offerings.id"), index=True)
    parent_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    student_name: Mapped[str] = mapped_column(String(200))
    parent_email: Mapped[str] = mapped_column(String(255), index=True)
    requested_slot: Mapped[str | None] = mapped_column(String(120), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    assessed_level: Mapped[str | None] = mapped_column(String(64), nullable=True)
    assessment_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="Pending")  # Pending | Confirmed | Cancelled
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DirectMessage(Base):
    __tablename__ = "direct_messages"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    sender_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    recipient_email: Mapped[str] = mapped_column(String(255), index=True)
    subject: Mapped[str] = mapped_column(String(255))
    body: Mapped[str] = mapped_column(Text)
    related_child: Mapped[str | None] = mapped_column(String(200), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SafeguardingCase(Base):
    __tablename__ = "safeguarding_cases"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    ref_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    student_name: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(120))
    summary: Mapped[str] = mapped_column(Text)
    reported_by: Mapped[str | None] = mapped_column(String(200), nullable=True)
    severity: Mapped[str] = mapped_column(String(32), default="Normal")  # Low | Normal | High
    status: Mapped[str] = mapped_column(String(32), default="Open")  # Open | Under review | Closed
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class MarketingCampaign(Base):
    __tablename__ = "marketing_campaigns"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    # null organisation_id = platform-wide campaign
    name: Mapped[str] = mapped_column(String(200))
    channel: Mapped[str] = mapped_column(String(32), default="email")  # email | sms | in_app | ads
    audience: Mapped[str] = mapped_column(String(200), default="All parents")
    message: Mapped[str] = mapped_column(Text)
    budget_gbp: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="Draft")  # Draft | Scheduled | Active | Sent | Paused
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SubscriptionPackage(Base):
    """Sellable school plan: Free listing, App 50 students, etc."""

    __tablename__ = "subscription_packages"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    price_gbp: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    billing_period: Mapped[str] = mapped_column(String(32), default="monthly")  # monthly | yearly | one_time
    # null = unlimited seats
    max_students: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_staff: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # JSON array of option codes, e.g. ["public_listing","online_classes","fees"]
    options_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=100)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SchoolSubscription(Base):
    __tablename__ = "school_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    package_id: Mapped[int | None] = mapped_column(ForeignKey("subscription_packages.id"), nullable=True, index=True)
    plan: Mapped[str] = mapped_column(String(64), default="Starter")  # mirrors package name/code
    amount_gbp: Mapped[float] = mapped_column(Numeric(10, 2), default=0)
    renews_on: Mapped[str | None] = mapped_column(String(32), nullable=True)  # ISO date string
    status: Mapped[str] = mapped_column(String(32), default="Active")  # Active | Trial | Past due | Cancelled
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RiskFlag(Base):
    __tablename__ = "risk_flags"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    signal: Mapped[str] = mapped_column(String(200))
    account_ref: Mapped[str] = mapped_column(String(200))
    score: Mapped[int] = mapped_column(Integer, default=50)
    status: Mapped[str] = mapped_column(String(32), default="Open")  # Open | Investigating | Resolved
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class TeachingCatalogOption(Base):
    """Admin-managed options shown on tutor registration (subjects, languages, etc.)."""

    __tablename__ = "teaching_catalog_options"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # language | age_group | level | subject | teaching_type
    category: Mapped[str] = mapped_column(String(32), index=True)
    label: Mapped[str] = mapped_column(String(120))
    label_ar: Mapped[str | None] = mapped_column(String(120), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    code: Mapped[str] = mapped_column(String(64), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=100)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
