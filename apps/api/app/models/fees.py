from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class FeeInvoice(Base):
    __tablename__ = "fee_invoices"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    invoice_no: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    family_name: Mapped[str] = mapped_column(String(200))
    payer_email: Mapped[str] = mapped_column(String(255), index=True)
    student_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True, index=True)
    description: Mapped[str] = mapped_column(String(500))
    amount_gbp: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    currency: Mapped[str] = mapped_column(String(3), default="gbp")  # snapshot at create; no conversion later
    discount_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    refund_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    receipt_no: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="Due")  # Due | Paid | Overdue | Cancelled | Refunded
    payment_provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    payment_ref: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
