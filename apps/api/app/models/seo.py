from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, Text, func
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
    # JSON: {"enabled":["en","ar",...],"default":"en","x_default":"en","priority":[...]}
    locales_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Default social / OG image absolute or site-relative URL
    default_og_image: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Integration credentials (secrets masked on GET). JSON object.
    integrations_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Sync schedule preferences JSON
    schedule_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SeoIndexNowSubmission(Base):
    """History of IndexNow submissions (Bing / Yandex / IndexNow hub)."""

    __tablename__ = "seo_indexnow_submissions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    trigger: Mapped[str] = mapped_column(String(64), default="manual")  # manual | publish | update | delete
    url_count: Mapped[int] = mapped_column(Integer, default=0)
    ok: Mapped[bool] = mapped_column(Boolean, default=False)
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    urls_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # sample / truncated list
    results_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SeoApiUsage(Base):
    """Per-call usage / cost tracking for GSC, Bing, DataForSEO, DeepSeek SEO assists."""

    __tablename__ = "seo_api_usage"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(64), index=True)  # gsc | bing | dataforseo | deepseek | indexnow
    action: Mapped[str] = mapped_column(String(128), default="call")
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    units: Mapped[int] = mapped_column(Integer, default=1)
    cost_micros: Mapped[int] = mapped_column(Integer, default=0)  # USD micros when known
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class SeoUrlStatus(Base):
    """Per-URL indexing status from inspections / submissions (evidence-based only)."""

    __tablename__ = "seo_url_status"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # No full-column index: utf8mb4 VARCHAR(1000) exceeds MariaDB's 3072-byte key limit.
    # migrate_lite adds a prefix index on url(191).
    url: Mapped[str] = mapped_column(String(1000))
    locale: Mapped[str | None] = mapped_column(String(8), nullable=True, index=True)
    status: Mapped[str] = mapped_column(
        String(32), default="unknown"
    )  # discovered | sitemap_submitted | indexnow_submitted | crawled | indexed | not_indexed | excluded | unknown | api_error
    source: Mapped[str] = mapped_column(String(64), default="internal")  # gsc | bing | indexnow | sitemap | internal
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    evidence_json: Mapped[str | None] = mapped_column(Text, nullable=True)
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
