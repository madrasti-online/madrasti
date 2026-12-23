import enum
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Enum, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class OrgType(str, enum.Enum):
    school = "school"


class Organisation(Base):
    __tablename__ = "organisations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200))
    name_ar: Mapped[str | None] = mapped_column(String(200), nullable=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    org_type: Mapped[OrgType] = mapped_column(Enum(OrgType), default=OrgType.school)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="gbp")  # iso 4217 lower-case; no FX
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    address: Mapped[str | None] = mapped_column(String(500), nullable=True)
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7), nullable=True)
    place_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    service_radius_km: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    is_listed: Mapped[bool] = mapped_column(Boolean, default=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    # draft | pending | approved | rejected. Existing schools stay approved.
    approval_status: Mapped[str] = mapped_column(String(16), default="approved")
    approval_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    is_claimed: Mapped[bool] = mapped_column(Boolean, default=False)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    # Super Admin keeps this school unlocked without a paid Management subscription.
    management_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    school_trial_started_on: Mapped[str | None] = mapped_column(String(16), nullable=True)
    school_trial_notified: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # HR & Finance / Frappe / commission / school gateway (secrets stay on API)
    frappe_company: Mapped[str | None] = mapped_column(String(140), nullable=True)
    commission_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 3), nullable=True)
    payment_gateway_mode: Mapped[str] = mapped_column(String(16), default="platform")  # platform | school
    school_stripe_secret: Mapped[str | None] = mapped_column(String(255), nullable=True)
    school_stripe_publishable: Mapped[str | None] = mapped_column(String(255), nullable=True)
    school_paypal_client_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    school_paypal_secret: Mapped[str | None] = mapped_column(String(255), nullable=True)
    hr_expiry_notified: Mapped[str | None] = mapped_column(String(64), nullable=True)  # e.g. 30,15,7
    il_expiry_notified: Mapped[str | None] = mapped_column(String(64), nullable=True)  # Interactive Learning 30,15,7
    # JSON list of calendar months (1-12) when teacher pay auto-generates, e.g. [9,10,11,12,1,2,3,4,5,6]
    teacher_pay_months_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    join_code: Mapped[str | None] = mapped_column(String(16), unique=True, index=True, nullable=True)
    # Shared PIN parents enter after scanning the school QR to link children
    parent_link_password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # JSON array of image URLs as text, e.g. ["https://...","https://..."]
    gallery_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # School registration wizard / contact extras as JSON
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    memberships = relationship("Membership", back_populates="organisation")
    entitlements = relationship("Entitlement", back_populates="organisation")
