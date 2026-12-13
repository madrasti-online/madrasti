"""Customer engagement: Chatwoot sessions, KB, leads, ticket links, audit, spend."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, LargeBinary, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class EngagementSetting(Base):
    __tablename__ = "engagement_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class EngagementSession(Base):
    __tablename__ = "engagement_sessions"
    __table_args__ = (UniqueConstraint("chatwoot_conversation_id", name="uq_eng_session_cw_conv"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    chatwoot_account_id: Mapped[str] = mapped_column(String(32), index=True)
    chatwoot_conversation_id: Mapped[str] = mapped_column(String(64), index=True)
    chatwoot_inbox_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    chatwoot_contact_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    channel: Mapped[str] = mapped_column(String(32), default="website")
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    control_mode: Mapped[str] = mapped_column(String(16), default="ai")  # ai | human | closed
    identity_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    identity_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    human_assignee: Mapped[str | None] = mapped_column(String(64), nullable=True)
    seen_message_ids_json: Mapped[str] = mapped_column(Text, default="[]")
    context_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EngagementMessage(Base):
    __tablename__ = "engagement_messages"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("engagement_sessions.id"), index=True)
    role: Mapped[str] = mapped_column(String(16))  # user | assistant | system | tool | human | note
    body: Mapped[str] = mapped_column(Text)
    chatwoot_message_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    private_note: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class EngagementWebhookEvent(Base):
    __tablename__ = "engagement_webhook_events"
    __table_args__ = (UniqueConstraint("event_key", name="uq_eng_webhook_event_key"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    event_key: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(24), default="pending")  # pending | done | skipped | failed
    payload_hash: Mapped[str] = mapped_column(String(64))
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    processed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EngagementKbArticle(Base):
    __tablename__ = "engagement_kb_articles"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(240))
    language: Mapped[str] = mapped_column(String(8), default="en", index=True)
    category: Mapped[str] = mapped_column(String(64), default="general", index=True)
    body: Mapped[str] = mapped_column(Text)
    # JSON list of primary + alternate customer questions
    questions_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_audience: Mapped[str | None] = mapped_column(String(160), nullable=True)  # parent|school|tutor|learner|…
    keywords: Mapped[str | None] = mapped_column(String(500), nullable=True)
    related_services: Mapped[str | None] = mapped_column(String(500), nullable=True)
    urls_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON list of verified URLs
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_reference: Mapped[str | None] = mapped_column(String(500), nullable=True)
    source_version: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # draft | published | archived (approved+enabled kept for legacy search)
    status: Mapped[str] = mapped_column(String(16), default="draft", index=True)
    priority: Mapped[int] = mapped_column(Integer, default=50)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    approved: Mapped[bool] = mapped_column(Boolean, default=False)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class EngagementUnansweredQuestion(Base):
    """Customer questions the agent could not answer reliably from KB/tools."""

    __tablename__ = "engagement_unanswered_questions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    question: Mapped[str] = mapped_column(Text)
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    channel: Mapped[str | None] = mapped_column(String(32), nullable=True)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("engagement_sessions.id"), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(24), default="open", index=True)  # open | converted | dismissed
    kb_best_score: Mapped[str | None] = mapped_column(String(24), nullable=True)
    article_id: Mapped[int | None] = mapped_column(ForeignKey("engagement_kb_articles.id"), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class EngagementLead(Base):
    __tablename__ = "engagement_leads"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lead_type: Mapped[str] = mapped_column(String(32), index=True)  # school|parent|learner|tutor|teacher|partner
    status: Mapped[str] = mapped_column(String(32), default="new", index=True)
    name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    preferred_contact: Mapped[str | None] = mapped_column(String(32), nullable=True)
    country: Mapped[str | None] = mapped_column(String(64), nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    service_interest: Mapped[str | None] = mapped_column(String(160), nullable=True)
    school_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    student_count: Mapped[str | None] = mapped_column(String(32), nullable=True)
    consent: Mapped[bool] = mapped_column(Boolean, default=False)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("engagement_sessions.id"), nullable=True)
    assigned_to: Mapped[str | None] = mapped_column(String(160), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    converted_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    converted_org_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class EngagementTicketLink(Base):
    """Thin pointer: Chatwoot conversation ↔ Frappe HD Ticket. Ticket body lives in Frappe."""

    __tablename__ = "engagement_ticket_links"
    __table_args__ = (UniqueConstraint("frappe_ticket_name", name="uq_eng_frappe_ticket"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("engagement_sessions.id"), nullable=True, index=True)
    chatwoot_conversation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    frappe_ticket_name: Mapped[str] = mapped_column(String(140), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EngagementAiUsage(Base):
    __tablename__ = "engagement_ai_usage"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    session_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    model: Mapped[str | None] = mapped_column(String(80), nullable=True)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_usd: Mapped[str | None] = mapped_column(String(24), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class EngagementAuditLog(Base):
    __tablename__ = "engagement_audit_logs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    action: Mapped[str] = mapped_column(String(80), index=True)
    actor: Mapped[str | None] = mapped_column(String(160), nullable=True)
    session_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    detail: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class EngagementFollowUp(Base):
    __tablename__ = "engagement_followups"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("engagement_leads.id"), nullable=True, index=True)
    session_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    title: Mapped[str] = mapped_column(String(240))
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
