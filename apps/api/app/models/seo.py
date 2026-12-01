from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SeoSettings(Base):
    """Singleton-ish platform SEO / analytics settings (id=1)."""

    __tablename__ = "seo_settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    site_name: Mapped[str] = mapped_column(String(200), default="Madrasti")
    default_meta_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    default_meta_description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    ga4_measurement_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    meta_pixel_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tiktok_pixel_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    gsc_verification: Mapped[str | None] = mapped_column(String(255), nullable=True)
    bing_verification: Mapped[str | None] = mapped_column(String(255), nullable=True)
    indexnow_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    robots_txt: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ClaimRequest(Base):
    __tablename__ = "claim_requests"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    listing_type: Mapped[str] = mapped_column(String(32))  # school | tutor
    listing_id: Mapped[int] = mapped_column()
    requester_email: Mapped[str] = mapped_column(String(255))
    requester_name: Mapped[str] = mapped_column(String(200))
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending")
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    invite_id: Mapped[int | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False)


class SchoolEnrolRequest(Base):
    """Parent interest to enrol a child — school staff follow up."""

    __tablename__ = "school_enrol_requests"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(index=True)
    requester_name: Mapped[str] = mapped_column(String(200))
    requester_email: Mapped[str] = mapped_column(String(255), index=True)
    requester_mobile: Mapped[str] = mapped_column(String(64))
    preferred_contact: Mapped[str] = mapped_column(String(32), default="whatsapp")  # whatsapp | email | call
    status: Mapped[str] = mapped_column(String(32), default="new")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TutorApplication(Base):
    """Open tutor signup awaiting admin approval."""

    __tablename__ = "tutor_applications"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    full_name: Mapped[str] = mapped_column(String(200))
    subjects: Mapped[str | None] = mapped_column(String(500), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Full registration answers as JSON object
    form_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Uploaded docs: [{"url","name","kind","description"}]
    documents_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending")
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    tutor_profile_id: Mapped[int | None] = mapped_column(nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
