from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class TutorProfile(Base):
    __tablename__ = "tutor_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    display_name: Mapped[str] = mapped_column(String(200))
    display_name_ar: Mapped[str | None] = mapped_column(String(200), nullable=True)
    first_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    last_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    bio_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    subjects: Mapped[str | None] = mapped_column(String(500), nullable=True)
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    city: Mapped[str | None] = mapped_column(String(120), nullable=True)
    is_listed: Mapped[bool] = mapped_column(Boolean, default=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    can_publish_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    # NULL = use platform default_commission_percent
    commission_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 3), nullable=True)
    # NULL = use platform max_free_demos_per_email
    max_free_demos: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Teacher lobby / join code for this tutor's live classes (shown in hub so they can change it)
    classroom_password: Mapped[str | None] = mapped_column(String(64), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="gbp")  # iso 4217 lower-case; no FX
    rate_from_gbp: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Full registration form payload (contact + teaching + docs metadata)
    details_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # JSON array: [{"url":"...","name":"DBS","kind":"cert"}]
    cert_docs_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Bank payout details: {account_name, bank_name, sort_code, account_number, iban}
    bank_details_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Payout requests: [{id, amount, currency, note, status, created_at}]
    payout_requests_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Weekly slots JSON: [{"dow":1,"start":"16:00","end":"17:00"}, ...]  dow 0=Mon..6=Sun
    availability_slots_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="tutor_profile")
    entitlements = relationship("Entitlement", back_populates="tutor_profile")
