import enum
from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, Enum, Numeric, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class ModuleKind(str, enum.Enum):
    core = "core"
    paid = "paid"
    usage = "usage"


class ModuleDefinition(Base):
    __tablename__ = "module_definitions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    kind: Mapped[ModuleKind] = mapped_column(Enum(ModuleKind), default=ModuleKind.paid)
    default_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    default_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    entitlements = relationship("Entitlement", back_populates="module")
