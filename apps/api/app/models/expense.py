from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

EXPENSE_CATEGORIES = (
    "Rent",
    "Salaries",
    "Utilities",
    "Supplies",
    "Transport",
    "Maintenance",
    "Insurance",
    "Other",
)
EXPENSE_METHODS = ("Cash", "Bank transfer", "Card", "Other")


class SchoolExpense(Base):
    """Money the school paid out. Stored with the school, not in a separate ledger."""

    __tablename__ = "school_expenses"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    expense_no: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    expense_on: Mapped[date] = mapped_column(Date, index=True)
    category: Mapped[str] = mapped_column(String(32), index=True)
    payee: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(String(500))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(3), default="gbp")
    payment_method: Mapped[str] = mapped_column(String(32), default="Bank transfer")
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
