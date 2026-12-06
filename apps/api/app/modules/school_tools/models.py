"""Tables owned by the school_tools module (created by Base.metadata.create_all on API start)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class FeeInvoiceMeta(Base):
    """Links a fee invoice to the class and semester it was billed for (invoices table has no such columns)."""

    __tablename__ = "fee_invoice_meta"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey("fee_invoices.id"), unique=True, index=True)
    class_group_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    semester_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    batch_ref: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    reminders_sent: Mapped[int] = mapped_column(Integer, default=0)
    last_reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TimetableSlot(Base):
    __tablename__ = "school_timetable_slots"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    class_group_id: Mapped[int] = mapped_column(ForeignKey("class_groups.id"), index=True)
    weekday: Mapped[int] = mapped_column(Integer)  # 0 = Monday … 6 = Sunday
    start_time: Mapped[str] = mapped_column(String(5))  # HH:MM
    end_time: Mapped[str] = mapped_column(String(5))
    subject: Mapped[str] = mapped_column(String(120))
    teacher_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    room: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class GradeAssessment(Base):
    """A test, homework, project or exam marked for a class."""

    __tablename__ = "school_grade_assessments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    class_group_id: Mapped[int] = mapped_column(ForeignKey("class_groups.id"), index=True)
    semester_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200))
    subject: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(24), default="test")  # test | homework | project | exam | oral
    max_score: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=100)
    assessed_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    published: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class GradeMark(Base):
    __tablename__ = "school_grade_marks"
    __table_args__ = (UniqueConstraint("assessment_id", "student_id", name="uq_grade_mark"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    assessment_id: Mapped[int] = mapped_column(ForeignKey("school_grade_assessments.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), index=True)
    score: Mapped[Decimal | None] = mapped_column(Numeric(8, 2), nullable=True)
    comment: Mapped[str | None] = mapped_column(String(500), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class ReportComment(Base):
    """Teacher's overall comment on a student's report card for a semester."""

    __tablename__ = "school_report_comments"
    __table_args__ = (UniqueConstraint("student_id", "semester_id", name="uq_report_comment"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), index=True)
    semester_id: Mapped[int] = mapped_column(Integer, index=True)
    comment: Mapped[str] = mapped_column(Text)
    author_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
