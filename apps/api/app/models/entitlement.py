import enum
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class EntitlementStatus(str, enum.Enum):
    active = "active"
    trial = "trial"
    suspended = "suspended"
    cancelled = "cancelled"


class Entitlement(Base):
    __tablename__ = "entitlements"
    __table_args__ = (
        UniqueConstraint("organisation_id", "module_code", name="uq_org_module"),
        UniqueConstraint("tutor_profile_id", "module_code", name="uq_tutor_module"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    module_id: Mapped[int] = mapped_column(ForeignKey("module_definitions.id"))
    module_code: Mapped[str] = mapped_column(String(64), index=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True)
    tutor_profile_id: Mapped[int | None] = mapped_column(ForeignKey("tutor_profiles.id"), nullable=True)
    status: Mapped[EntitlementStatus] = mapped_column(
        Enum(EntitlementStatus), default=EntitlementStatus.active
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    module = relationship("ModuleDefinition", back_populates="entitlements")
    organisation = relationship("Organisation", back_populates="entitlements")
    tutor_profile = relationship("TutorProfile", back_populates="entitlements")
