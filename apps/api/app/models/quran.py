"""Quran module models — settings, diagnostics, Content Sync library, reciter coverage."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class QuranSyncState(Base):
    """Content Sync checkpoint (token per resources filter)."""

    __tablename__ = "quran_sync_state"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    environment: Mapped[str] = mapped_column(String(32), default="production")
    resources_filter: Mapped[str] = mapped_column(String(512), default="")
    sync_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_bootstrap_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_sync_status: Mapped[str] = mapped_column(String(32), default="never")  # never|ok|failed|running
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    next_scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranChapter(Base):
    """Local chapter rows from Content Sync quran_core:1."""

    __tablename__ = "quran_chapters"
    __table_args__ = (UniqueConstraint("environment", "provider_id", name="uq_quran_chapter_env"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    environment: Mapped[str] = mapped_column(String(32), default="production", index=True)
    provider_id: Mapped[int] = mapped_column(Integer)  # chapter id from QF
    chapter_number: Mapped[int] = mapped_column(Integer, index=True)
    name_arabic: Mapped[str] = mapped_column(String(200), default="")
    name_simple: Mapped[str] = mapped_column(String(200), default="")
    name_complex: Mapped[str | None] = mapped_column(String(200), nullable=True)
    revelation_place: Mapped[str | None] = mapped_column(String(64), nullable=True)
    verses_count: Mapped[int] = mapped_column(Integer, default=0)
    bismillah_pre: Mapped[bool] = mapped_column(Boolean, default=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranVerse(Base):
    __tablename__ = "quran_verses"
    __table_args__ = (UniqueConstraint("environment", "provider_id", name="uq_quran_verse_env"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    environment: Mapped[str] = mapped_column(String(32), default="production", index=True)
    provider_id: Mapped[int] = mapped_column(Integer)  # verse id from QF
    chapter_number: Mapped[int] = mapped_column(Integer, index=True)
    verse_number: Mapped[int] = mapped_column(Integer)
    verse_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    verse_key: Mapped[str] = mapped_column(String(16), index=True)
    text_uthmani: Mapped[str] = mapped_column(Text, default="")
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranWord(Base):
    __tablename__ = "quran_words"
    __table_args__ = (UniqueConstraint("environment", "provider_id", name="uq_quran_word_env"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    environment: Mapped[str] = mapped_column(String(32), default="production", index=True)
    provider_id: Mapped[int] = mapped_column(Integer)
    verse_provider_id: Mapped[int] = mapped_column(Integer, index=True)
    chapter_number: Mapped[int] = mapped_column(Integer, index=True)
    verse_key: Mapped[str] = mapped_column(String(16), index=True)
    position: Mapped[int] = mapped_column(Integer)
    location: Mapped[str | None] = mapped_column(String(32), nullable=True)
    char_type_name: Mapped[str | None] = mapped_column(String(32), nullable=True)
    text_uthmani: Mapped[str] = mapped_column(Text, default="")
    text_imlaei: Mapped[str | None] = mapped_column(Text, nullable=True)
    text_indopak_nastaleeq: Mapped[str | None] = mapped_column(Text, nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranAssignment(Base):
    """School Quran homework — ayah range memorisation / listening task."""

    __tablename__ = "quran_assignments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    class_group_id: Mapped[int] = mapped_column(ForeignKey("class_groups.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    chapter_number: Mapped[int] = mapped_column(Integer)
    ayah_from: Mapped[int] = mapped_column(Integer)
    ayah_to: Mapped[int] = mapped_column(Integer)
    reciter_id: Mapped[int | None] = mapped_column(ForeignKey("quran_reciters.id"), nullable=True)
    mode: Mapped[str] = mapped_column(String(32), default="listening")  # listening | sync_memorisation
    status: Mapped[str] = mapped_column(String(32), default="Draft")  # Draft | Published | Archived
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    audience_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranMemorisationSession(Base):
    """Guided memorisation workflow for one student on one assignment."""

    __tablename__ = "quran_memorisation_sessions"
    __table_args__ = (
        UniqueConstraint("assignment_id", "student_id", name="uq_quran_session_assignment_student"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("quran_assignments.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), index=True)
    # revision|listen|repeat|memorise|record|compare|submit|done
    current_step: Mapped[str] = mapped_column(String(32), default="revision")
    # in_progress|submitted|assessed|needs_resubmit
    status: Mapped[str] = mapped_column(String(32), default="in_progress", index=True)
    hide_text: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_revision_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranRecording(Base):
    """Private recording — path never public; serve via auth-gated route."""

    __tablename__ = "quran_recordings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    assignment_id: Mapped[int | None] = mapped_column(ForeignKey("quran_assignments.id"), nullable=True, index=True)
    session_id: Mapped[int | None] = mapped_column(
        ForeignKey("quran_memorisation_sessions.id"), nullable=True, index=True
    )
    personal_session_id: Mapped[int | None] = mapped_column(
        ForeignKey("quran_personal_sessions.id"), nullable=True, index=True
    )
    student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    storage_relpath: Mapped[str] = mapped_column(String(500))  # under var/quran_recordings/
    original_filename: Mapped[str | None] = mapped_column(String(200), nullable=True)
    mime_type: Mapped[str] = mapped_column(String(120), default="audio/webm")
    byte_size: Mapped[int] = mapped_column(Integer, default=0)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # draft|submitted
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class QuranProgramme(Base):
    """Personal memorisation programme (school student or independent user)."""

    __tablename__ = "quran_programmes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True, index=True)
    organisation_id: Mapped[int | None] = mapped_column(ForeignKey("organisations.id"), nullable=True, index=True)
    # active|paused|completed
    status: Mapped[str] = mapped_column(String(32), default="active", index=True)
    level: Mapped[str] = mapped_column(String(32), default="beginner")  # beginner|some|advanced
    goal_kind: Mapped[str] = mapped_column(String(32), default="surah")  # surah|juz|juz_amma|full
    goal_chapter: Mapped[int | None] = mapped_column(Integer, nullable=True)
    goal_juz: Mapped[int | None] = mapped_column(Integer, nullable=True)
    days_json: Mapped[str] = mapped_column(Text, default="[0,1,2,3,4,5,6]")  # weekday 0=Mon
    session_minutes: Mapped[int] = mapped_column(Integer, default=15)
    reminder_time: Mapped[str | None] = mapped_column(String(8), nullable=True)  # HH:MM
    reciter_id: Mapped[int | None] = mapped_column(ForeignKey("quran_reciters.id"), nullable=True)
    target_ayahs: Mapped[int] = mapped_column(Integer, default=5)
    new_limit: Mapped[int] = mapped_column(Integer, default=5)
    starts_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    reads_independently: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    paused_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # memorize|revision|consolidation — separate from goal_kind (surah/juz range)
    goal: Mapped[str] = mapped_column(String(32), default="memorize")
    # self_study|async_muhaffiz|live_muhaffiz
    track: Mapped[str] = mapped_column(String(32), default="self_study")
    start_surah: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_juz: Mapped[int | None] = mapped_column(Integer, nullable=True)
    days_per_week: Mapped[int | None] = mapped_column(Integer, nullable=True)
    minutes_per_day: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranProgrammePrior(Base):
    """Already-memorised ranges seeded at programme creation."""

    __tablename__ = "quran_programme_priors"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    programme_id: Mapped[int] = mapped_column(ForeignKey("quran_programmes.id"), index=True)
    chapter_number: Mapped[int] = mapped_column(Integer)
    ayah_from: Mapped[int] = mapped_column(Integer)
    ayah_to: Mapped[int] = mapped_column(Integer)


class QuranAyahMastery(Base):
    """Ayah-level SRS card — engine of record for revision."""

    __tablename__ = "quran_ayah_mastery"
    __table_args__ = (UniqueConstraint("user_id", "verse_key", name="uq_quran_mastery_user_verse"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    verse_key: Mapped[str] = mapped_column(String(16), index=True)
    chapter_number: Mapped[int] = mapped_column(Integer, index=True)
    verse_number: Mapped[int] = mapped_column(Integer)
    # new|learning|recent|older|mastered|needs_revision|needs_relearning
    status: Mapped[str] = mapped_column(String(32), default="new", index=True)
    interval_days: Mapped[int] = mapped_column(Integer, default=0)
    streak: Mapped[int] = mapped_column(Integer, default=0)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_result: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source: Mapped[str] = mapped_column(String(32), default="personal")  # personal|school
    last_session_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_assessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranRevisionEvent(Base):
    """Append-only revision history."""

    __tablename__ = "quran_revision_events"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    verse_key: Mapped[str] = mapped_column(String(16), index=True)
    result: Mapped[str] = mapped_column(String(32))
    interval_before: Mapped[int] = mapped_column(Integer, default=0)
    interval_after: Mapped[int] = mapped_column(Integer, default=0)
    due_before: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    due_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    session_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    assessment_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    kind: Mapped[str] = mapped_column(String(16), default="self")  # self|teacher
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class QuranPersonalSession(Base):
    """Generated daily personal memorisation session."""

    __tablename__ = "quran_personal_sessions"
    __table_args__ = (
        UniqueConstraint("programme_id", "scheduled_on", name="uq_quran_personal_session_day"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    programme_id: Mapped[int] = mapped_column(ForeignKey("quran_programmes.id"), index=True)
    scheduled_on: Mapped[date] = mapped_column(Date, index=True)
    # pending|in_progress|completed|missed|rescheduled
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)
    current_step: Mapped[str] = mapped_column(String(32), default="revision")
    hide_text: Mapped[bool] = mapped_column(Boolean, default=False)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    self_assessment: Mapped[str | None] = mapped_column(String(32), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranAssessment(Base):
    """Teacher assessment — no AI Tajweed scoring."""

    __tablename__ = "quran_assessments"
    __table_args__ = (UniqueConstraint("session_id", name="uq_quran_assessment_session"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("quran_assignments.id"), index=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("quran_memorisation_sessions.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), index=True)
    # pending|mastered|needs_revision|needs_relearning
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    categories_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    ayah_notes_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    assessed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    assessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranRecitationSubmission(Base):
    """Async recitation sent to a Muhaffiz for voice review."""

    __tablename__ = "quran_recitation_submissions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    student_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id"), nullable=True, index=True)
    muhaffiz_id: Mapped[int | None] = mapped_column(ForeignKey("tutor_profiles.id"), nullable=True, index=True)
    surah: Mapped[int] = mapped_column(Integer)
    ayah_from: Mapped[int] = mapped_column(Integer)
    ayah_to: Mapped[int] = mapped_column(Integer)
    student_recording_id: Mapped[int | None] = mapped_column(ForeignKey("quran_recordings.id"), nullable=True)
    student_audio_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    # pending|approved|needs_redo
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)
    muhaffiz_recording_id: Mapped[int | None] = mapped_column(ForeignKey("quran_recordings.id"), nullable=True)
    muhaffiz_audio_url: Mapped[str | None] = mapped_column(String(300), nullable=True)
    tajweed_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    track: Mapped[str] = mapped_column(String(32), default="self_study")
    credit_spent: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class QuranDiagnosticRun(Base):
    __tablename__ = "quran_diagnostic_runs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    environment: Mapped[str] = mapped_column(String(32), default="production")
    triggered_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="running")  # running|completed|failed
    overall_ok: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    summary_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class QuranDiagnosticResult(Base):
    __tablename__ = "quran_diagnostic_results"
    __table_args__ = (UniqueConstraint("run_id", "test_key", name="uq_quran_diag_run_test"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("quran_diagnostic_runs.id"), index=True)
    test_key: Mapped[str] = mapped_column(String(64), index=True)
    test_label: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(32), default="not_tested")
    # passed | failed | partially_supported | not_tested
    http_status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    executed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class QuranReciter(Base):
    """Discovered chapter-reciters (Audio::Recitation.id)."""

    __tablename__ = "quran_reciters"
    __table_args__ = (UniqueConstraint("provider_reciter_id", "environment", name="uq_quran_reciter_env"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    provider_reciter_id: Mapped[int] = mapped_column(Integer, index=True)  # chapter-reciter id
    person_reciter_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    name_en: Mapped[str] = mapped_column(String(200), default="")
    name_ar: Mapped[str | None] = mapped_column(String(200), nullable=True)
    style: Mapped[str | None] = mapped_column(String(120), nullable=True)
    qirat: Mapped[str | None] = mapped_column(String(120), nullable=True)
    beta: Mapped[bool] = mapped_column(Boolean, default=False)
    environment: Mapped[str] = mapped_column(String(32), default="production")
    enabled_listening: Mapped[bool] = mapped_column(Boolean, default=False)
    enabled_sync_memorisation: Mapped[bool] = mapped_column(Boolean, default=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    priority_candidate: Mapped[bool] = mapped_column(Boolean, default=False)
    last_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranReciterCoverage(Base):
    __tablename__ = "quran_reciter_coverage"
    __table_args__ = (UniqueConstraint("reciter_id", name="uq_quran_reciter_coverage"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    reciter_id: Mapped[int] = mapped_column(ForeignKey("quran_reciters.id"), index=True)
    surahs_available: Mapped[int] = mapped_column(Integer, default=0)
    surahs_with_audio: Mapped[int] = mapped_column(Integer, default=0)
    verses_with_timing: Mapped[int] = mapped_column(Integer, default=0)
    verses_with_complete_word_timing: Mapped[int] = mapped_column(Integer, default=0)
    verses_expected: Mapped[int] = mapped_column(Integer, default=0)
    timing_coverage_pct: Mapped[float] = mapped_column(Float, default=0.0)
    word_timing_complete_all_114: Mapped[bool] = mapped_column(Boolean, default=False)
    audio_available: Mapped[bool] = mapped_column(Boolean, default=False)
    last_audit_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_audit_status: Mapped[str] = mapped_column(String(32), default="never")
    detail_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class QuranJob(Base):
    """Background jobs: coverage_audit, sync_bootstrap, etc."""

    __tablename__ = "quran_jobs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    job_type: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(32), default="queued", index=True)
    # queued|running|paused|completed|failed|cancelled
    progress_pct: Mapped[int] = mapped_column(Integer, default=0)
    progress_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
