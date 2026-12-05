"""Self Study skills map, curricula, timetable and AI coach records."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SelfStudySkillMapEntry(Base):
    """Maps approved StudyLesson / activity to skills — approval required before curriculum use."""

    __tablename__ = "self_study_skill_map_entries"
    __table_args__ = (
        UniqueConstraint("lesson_id", "skill_id", name="uq_ss_skill_map_lesson_skill"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    skill_id: Mapped[str] = mapped_column(String(120), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("study_lessons.id"), index=True)
    activity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    learning_objective_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    prerequisites_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    age_bands_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    proficiency: Mapped[str | None] = mapped_column(String(32), nullable=True)
    difficulty: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sequence_hint: Mapped[int] = mapped_column(Integer, default=0)
    estimated_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    requires_adult_assistance: Mapped[bool] = mapped_column(Boolean, default=False)
    instruction_language: Mapped[str | None] = mapped_column(String(16), nullable=True)
    has_audio: Mapped[bool] = mapped_column(Boolean, default=False)
    has_visual_explanation: Mapped[bool] = mapped_column(Boolean, default=False)
    independent_study_suitable: Mapped[bool] = mapped_column(Boolean, default=False)
    approval_status: Mapped[str] = mapped_column(String(32), default="pending")  # pending|approved|rejected
    approved_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyCurriculum(Base):
    __tablename__ = "self_study_curricula"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(32), default="draft")  # draft|active|archived
    source: Mapped[str] = mapped_column(String(32), default="deterministic")  # deterministic|ai_coach
    goals_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    coverage_gaps_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    items_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # ordered lesson refs
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudySchedule(Base):
    __tablename__ = "self_study_schedules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), unique=True, index=True)
    study_days_json: Mapped[str] = mapped_column(Text, default="[]")
    session_minutes: Mapped[int] = mapped_column(Integer, default=20)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    pace: Mapped[str] = mapped_column(String(32), default="steady")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudySession(Base):
    __tablename__ = "self_study_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    curriculum_id: Mapped[int | None] = mapped_column(ForeignKey("self_study_curricula.id"), nullable=True)
    scheduled_on: Mapped[date] = mapped_column(Date, index=True)
    session_kind: Mapped[str] = mapped_column(String(32), default="lesson")  # lesson|review|monthly_assessment
    status: Mapped[str] = mapped_column(String(32), default="upcoming")  # upcoming|completed|missed|rescheduled
    lesson_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    objectives_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    continue_position_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    sequence_index: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyCoachRecommendation(Base):
    __tablename__ = "self_study_coach_recommendations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    trigger: Mapped[str] = mapped_column(String(64))  # initial|reassessment|adjustment
    status: Mapped[str] = mapped_column(String(32), default="proposed")  # proposed|applied|rejected|fallback
    provider: Mapped[str] = mapped_column(String(32), default="deepseek")
    recommendation_json: Mapped[str] = mapped_column(Text)
    validated_lesson_ids_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejected_invented_ids_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    token_usage_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    estimated_cost_usd: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SelfStudyObjectiveEvidence(Base):
    """Server-side objective evidence for Arabic Self Study (D2/D3 adaptation)."""

    __tablename__ = "self_study_objective_evidence"
    __table_args__ = (
        UniqueConstraint("learner_id", "objective_id", name="uq_ss_obj_evidence_learner_obj"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    objective_id: Mapped[str] = mapped_column(String(64), index=True)
    skill_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    correct: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer, default=0)
    occasions: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(32), default="developing")  # developing|mastered|limited|locked
    provenance: Mapped[str] = mapped_column(String(64), default="activity")  # activity|placement|diagnostic|review|monthly
    last_result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    graph_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyQuranLearnerLink(Base):
    """Binds SelfStudyLearner to a personal Quran programme (D5)."""

    __tablename__ = "self_study_quran_learner_links"
    __table_args__ = (
        UniqueConstraint("learner_id", name="uq_ss_quran_link_learner"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    quran_programme_id: Mapped[int] = mapped_column(Integer, index=True)
    user_id: Mapped[int] = mapped_column(Integer, index=True)  # programme owner user
    status: Mapped[str] = mapped_column(String(32), default="active")
    # D6: self-reported prior ranges — unverified until evidence collected
    unverified_priors_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    readiness_pathway: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyFrameworkVersion(Base):
    """Published Self Study educational framework snapshots (Phase 5 ready)."""

    __tablename__ = "self_study_framework_versions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    product: Mapped[str] = mapped_column(String(32), index=True)  # arabic|quran
    version: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32), default="draft")  # draft|published|retired
    payload_json: Mapped[str] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    published_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SelfStudyQuranEvidence(Base):
    """Learner-scoped Quran evidence for Self Study — isolated from personal/school mastery."""

    __tablename__ = "self_study_quran_evidence"
    __table_args__ = (
        UniqueConstraint("learner_id", "verse_key", name="uq_ss_quran_evidence_learner_verse"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    quran_programme_id: Mapped[int] = mapped_column(Integer, index=True)
    verse_key: Mapped[str] = mapped_column(String(16), index=True)
    chapter_number: Mapped[int] = mapped_column(Integer)
    verse_number: Mapped[int] = mapped_column(Integer)
    # unverified_prior|baseline_due|learning|recent|older|mastered_verified|needs_revision
    status: Mapped[str] = mapped_column(String(32), default="learning", index=True)
    provenance: Mapped[str] = mapped_column(String(64), default="ss_activity")
    verified: Mapped[bool] = mapped_column(default=False)
    occasions: Mapped[int] = mapped_column(Integer, default=0)
    last_result: Mapped[str | None] = mapped_column(String(64), nullable=True)
    last_result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
