"""Hour packs, review packs, learner balances, and tutor wallet credits."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TutorCreditPack(Base):
    """Tutor-sold hour pack or recitation-review pack, listed as a marketplace product."""

    __tablename__ = "tutor_credit_packs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)  # hours | reviews
    title: Mapped[str] = mapped_column(String(200))
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    price_gbp: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    marketplace_product_id: Mapped[int | None] = mapped_column(
        ForeignKey("marketplace_products.id"), nullable=True, index=True
    )
    status: Mapped[str] = mapped_column(String(32), default="Live")  # Live | Archived
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudentTutorBalance(Base):
    """Prepaid live hours and recitation reviews for one buyer and tutor."""

    __tablename__ = "student_tutor_balances"
    __table_args__ = (UniqueConstraint("user_id", "tutor_profile_id", name="uq_student_tutor_balance"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    remaining_live_hours: Mapped[int] = mapped_column(Integer, default=0)
    remaining_recitation_reviews: Mapped[int] = mapped_column(Integer, default=0)
    review_unit_price_gbp: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class TutorWalletCredit(Base):
    """Gross earnings from pack sales and approved recitation reviews."""

    __tablename__ = "tutor_wallet_credits"
    __table_args__ = (UniqueConstraint("source", "source_id", name="uq_tutor_wallet_credit_source"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    source: Mapped[str] = mapped_column(String(32), index=True)  # pack_sale | recitation_review
    source_id: Mapped[int] = mapped_column(Integer, index=True)
    gross_gbp: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TutorHourUse(Base):
    """A confirmed booking that consumed one prepaid live hour."""

    __tablename__ = "tutor_hour_uses"
    __table_args__ = (UniqueConstraint("booking_id", name="uq_tutor_hour_use_booking"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("tutor_bookings.id"), index=True)
    tutor_profile_id: Mapped[int] = mapped_column(ForeignKey("tutor_profiles.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
