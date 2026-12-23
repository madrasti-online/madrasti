from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, func  # noqa: F401 — Integer used by RiskFlag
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
    family_child_id: Mapped[int | None] = mapped_column(ForeignKey("family_children.id"), nullable=True, index=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True, index=True)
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
    severity: Mapped[str] = mapped_column(String(32), default="Medium")  # Low | Medium | High | Critical (+ legacy Normal)
    status: Mapped[str] = mapped_column(String(32), default="New")  # New | Under Review | Action Required | Monitoring | Escalated | Closed (+ legacy)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    jurisdiction: Mapped[str] = mapped_column(String(16), default="school")  # school | platform
    student_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    involved_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    involved_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    tutor_profile_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    class_group_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    booking_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reporter_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    reporter_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    reporter_contact: Mapped[str | None] = mapped_column(String(255), nullable=True)
    assigned_officer_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    immediate_danger: Mapped[bool] = mapped_column(Boolean, default=False)
    report_to_madrasti: Mapped[bool] = mapped_column(Boolean, default=False)
    incident_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    follow_up_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    escalated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closure_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reopen_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    external_referral: Mapped[str | None] = mapped_column(Text, nullable=True)
    context_label: Mapped[str | None] = mapped_column(String(255), nullable=True)


class SafeguardingOfficer(Base):
    __tablename__ = "safeguarding_officers"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    scope: Mapped[str] = mapped_column(String(16), default="school")  # school | platform
    organisation_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    user_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    role: Mapped[str] = mapped_column(String(16), default="dsl")  # dsl | deputy
    full_name: Mapped[str] = mapped_column(String(200))
    position: Mapped[str | None] = mapped_column(String(120), nullable=True)
    email: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    confirmed: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    updated_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)


class SafeguardingNote(Base):
    __tablename__ = "safeguarding_notes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("safeguarding_cases.id"), index=True)
    author_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SafeguardingAction(Base):
    __tablename__ = "safeguarding_actions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("safeguarding_cases.id"), index=True)
    author_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    action_type: Mapped[str] = mapped_column(String(64), default="note")
    body: Mapped[str] = mapped_column(Text)
    follow_up_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SafeguardingAttachment(Base):
    __tablename__ = "safeguarding_attachments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("safeguarding_cases.id"), index=True)
    filename: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64), unique=True)
    content_type: Mapped[str] = mapped_column(String(120))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SafeguardingAudit(Base):
    __tablename__ = "safeguarding_audit"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    case_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    organisation_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    actor_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    action: Mapped[str] = mapped_column(String(64))
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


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
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False)
    grandfather_modules_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    stripe_subscription_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
    stripe_customer_id: Mapped[str | None] = mapped_column(String(128), nullable=True)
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
