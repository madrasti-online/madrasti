"""Self Study — independent learners (no organisation required)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class SelfStudyLearner(Base):
    """Independent learner profile linked to a User account (not a school StudentProfile).

    Parent relationship is ONLY via SelfStudyParentLink — no parent_user_id here.
    """

    __tablename__ = "self_study_learners"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    family_child_id: Mapped[int | None] = mapped_column(ForeignKey("family_children.id"), nullable=True, index=True)
    display_name: Mapped[str] = mapped_column(String(200))
    learner_kind: Mapped[str] = mapped_column(String(16), default="child")  # child | adult
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)
    age_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    age_band: Mapped[str | None] = mapped_column(String(16), nullable=True)  # 4-6|7-9|10-12|13-16|adult
    country_code: Mapped[str | None] = mapped_column(String(2), nullable=True)
    preferred_language: Mapped[str] = mapped_column(String(8), default="ar")
    profile_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    level_override: Mapped[str | None] = mapped_column(String(64), nullable=True)
    progression_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    parental_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active")  # active | suspended | archived
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyParentLink(Base):
    """Sole authoritative parent ↔ learner relationship for Self Study."""

    __tablename__ = "self_study_parent_links"
    __table_args__ = (
        UniqueConstraint("parent_user_id", "learner_id", name="uq_ss_parent_learner"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    parent_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    relationship_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    can_manage_subscription: Mapped[bool] = mapped_column(Boolean, default=True)
    can_edit_schedule: Mapped[bool] = mapped_column(Boolean, default=True)
    can_view_progress: Mapped[bool] = mapped_column(Boolean, default=True)
    can_confirm_memorisation: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(32), default="active")  # active | revoked
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyPlan(Base):
    """Configurable annual Self Study subscription product."""

    __tablename__ = "self_study_plans"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # arabic | quran | complete
    name_en: Mapped[str] = mapped_column(String(120))
    name_ar: Mapped[str] = mapped_column(String(120))
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    product_scope: Mapped[str] = mapped_column(String(32))  # arabic | quran | complete
    price_amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=Decimal("0.00"))
    currency: Mapped[str] = mapped_column(String(8), default="gbp")
    billing_period: Mapped[str] = mapped_column(String(16), default="yearly")
    includes_arabic: Mapped[bool] = mapped_column(Boolean, default=False)
    includes_quran: Mapped[bool] = mapped_column(Boolean, default=False)
    free_content_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)  # admin must activate
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyFamilyDiscountRule(Base):
    """Configurable family discount by eligible subscribed child count (no hardcoded %)."""

    __tablename__ = "self_study_family_discount_rules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    min_children: Mapped[int] = mapped_column(Integer)
    max_children: Mapped[int | None] = mapped_column(Integer, nullable=True)  # null = no upper bound
    discount_percent: Mapped[Decimal] = mapped_column(Numeric(6, 3), default=Decimal("0.000"))
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    label_en: Mapped[str | None] = mapped_column(String(120), nullable=True)
    label_ar: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudySubscription(Base):
    """Learner-scoped annual subscription (not school organisation).

    Overlapping active entitlements are prevented in application logic (Phase 3).
    """

    __tablename__ = "self_study_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("self_study_plans.id"), index=True)
    product_scope: Mapped[str] = mapped_column(String(32))  # denormalised arabic|quran|complete
    status: Mapped[str] = mapped_column(String(32), default="pending")  # pending|active|past_due|cancelled|expired
    starts_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    renews_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    family_group_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    list_price_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    discount_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 3), nullable=True)
    discount_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    final_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    currency: Mapped[str] = mapped_column(String(8), default="gbp")
    payment_provider: Mapped[str | None] = mapped_column(String(32), nullable=True)
    payment_ref: Mapped[str | None] = mapped_column(String(255), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PlacementBank(Base):
    """Versioned placement question bank metadata."""

    __tablename__ = "self_study_placement_banks"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    bank_id: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    schema_version: Mapped[str] = mapped_column(String(32), default="1.0.0")
    language: Mapped[str] = mapped_column(String(8), default="ar")
    subject: Mapped[str] = mapped_column(String(32), default="arabic")
    status: Mapped[str] = mapped_column(String(32), default="draft")  # draft | published | archived
    educational_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    calibration_status: Mapped[str] = mapped_column(String(32), default="requires_calibration")
    source_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    notes_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    policy_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    counts_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PlacementQuestion(Base):
    """Stable placement question identity (latest approved payload mirrored for queries)."""

    __tablename__ = "self_study_placement_questions"
    __table_args__ = (
        UniqueConstraint("bank_id", "question_id", name="uq_ss_placement_qid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    bank_id: Mapped[str] = mapped_column(String(120), index=True)
    question_id: Mapped[str] = mapped_column(String(64), index=True)
    age_band: Mapped[str] = mapped_column(String(16), index=True)
    skill: Mapped[str] = mapped_column(String(64), index=True)
    difficulty: Mapped[int] = mapped_column(Integer, default=1)
    question_type: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(64), default="draft_review_required", index=True)
    audio_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    current_version: Mapped[int] = mapped_column(Integer, default=1)
    prompt_ar: Mapped[str] = mapped_column(Text)
    options_json: Mapped[str] = mapped_column(Text)
    correct_option_id: Mapped[str] = mapped_column(String(32))
    explanation_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    scoring_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    content_hash: Mapped[str] = mapped_column(String(64), index=True)
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class PlacementQuestionVersion(Base):
    """Immutable version history for placement questions."""

    __tablename__ = "self_study_placement_question_versions"
    __table_args__ = (
        UniqueConstraint("bank_id", "question_id", "version", name="uq_ss_placement_qver"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    bank_id: Mapped[str] = mapped_column(String(120), index=True)
    question_id: Mapped[str] = mapped_column(String(64), index=True)
    version: Mapped[int] = mapped_column(Integer)
    payload_json: Mapped[str] = mapped_column(Text)
    content_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PlacementSession(Base):
    """Temporary secure anonymous (or claimed) assessment session."""

    __tablename__ = "self_study_placement_sessions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    claim_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    reference_code: Mapped[str | None] = mapped_column(String(16), unique=True, nullable=True, index=True)
    subject: Mapped[str] = mapped_column(String(32), default="arabic")  # arabic|quran|both
    status: Mapped[str] = mapped_column(String(32), default="questionnaire")  # questionnaire|assessing|completed|claimed|expired
    ip_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    user_agent_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    questionnaire_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    questionnaire_step: Mapped[str | None] = mapped_column(String(64), nullable=True)
    selected_question_ids_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    answers_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    engine_state_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    coverage_gaps_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    claimed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    claimed_learner_id: Mapped[int | None] = mapped_column(
        ForeignKey("self_study_learners.id"), nullable=True, index=True
    )
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Account that owns this assessment. Login is required; set when the session starts.
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyAssessmentFollowUp(Base):
    """Emails collected after placement assessment for later nurture / sales follow-up."""

    __tablename__ = "self_study_assessment_followups"
    __table_args__ = (
        UniqueConstraint("email", "session_id", name="uq_ss_followup_email_session"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    email: Mapped[str] = mapped_column(String(255), index=True)
    session_id: Mapped[int | None] = mapped_column(
        ForeignKey("self_study_placement_sessions.id"), nullable=True, index=True
    )
    reference_code: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)
    subject: Mapped[str] = mapped_column(String(32), default="arabic")
    lang: Mapped[str] = mapped_column(String(8), default="en")
    source: Mapped[str] = mapped_column(String(32), default="email_report")  # email_report | register_claim
    status: Mapped[str] = mapped_column(String(32), default="new", index=True)  # new|contacted|converted|unsubscribed
    report_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyNotificationPreference(Base):
    """Per-user notification preferences for Self Study (email + push)."""

    __tablename__ = "self_study_notification_preferences"
    __table_args__ = (UniqueConstraint("user_id", name="uq_ss_notif_pref_user"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    email_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    push_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    kinds_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # {kind: bool}
    quiet_hours_start: Mapped[str | None] = mapped_column(String(8), nullable=True)  # HH:MM
    quiet_hours_end: Mapped[str | None] = mapped_column(String(8), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SelfStudyMistake(Base):
    """Queued lesson mistakes for later review. Does not rewrite lesson bodies."""

    __tablename__ = "self_study_mistakes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("self_study_learners.id"), index=True)
    lesson_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    prompt: Mapped[str] = mapped_column(String(500))
    expected: Mapped[str | None] = mapped_column(String(500), nullable=True)
    given_answer: Mapped[str | None] = mapped_column("given_answer", String(500), nullable=True)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SelfStudyAnalyticsEvent(Base):
    """Lightweight product analytics for Self Study funnels (no child PII)."""

    __tablename__ = "self_study_analytics_events"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    event_name: Mapped[str] = mapped_column(String(64), index=True)
    actor_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    learner_id: Mapped[int | None] = mapped_column(
        ForeignKey("self_study_learners.id"), nullable=True, index=True
    )
    session_token_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    props_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
