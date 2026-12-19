"""Interactive Learning System — curriculum, lessons, jobs, media, progress."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StudyCurriculumEntry(Base):
    __tablename__ = "study_curriculum_entries"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lesson_code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(300))
    title_ar: Mapped[str | None] = mapped_column(String(300), nullable=True)
    age_band: Mapped[str] = mapped_column(String(32), index=True)  # 4-6 | 7-9 | 10-12 | 13-16
    proficiency: Mapped[str | None] = mapped_column(String(64), nullable=True)
    category: Mapped[str] = mapped_column(String(120), index=True)
    topic: Mapped[str | None] = mapped_column(String(300), nullable=True)
    objectives: Mapped[str | None] = mapped_column(Text, nullable=True)
    sequence: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    # draft | approved | rejected
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyLesson(Base):
    __tablename__ = "study_lessons"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    curriculum_entry_id: Mapped[int | None] = mapped_column(
        ForeignKey("study_curriculum_entries.id"), nullable=True, index=True
    )
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    age_band: Mapped[str] = mapped_column(String(32), index=True)
    category: Mapped[str] = mapped_column(String(120), index=True)
    proficiency: Mapped[str | None] = mapped_column(String(64), nullable=True)
    difficulty: Mapped[str | None] = mapped_column(String(32), nullable=True)  # easy | medium | hard
    estimated_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tags_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    # draft | review | approved | published | archived
    # Teachers/schools only see published lessons that are explicitly distributed.
    school_distributed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    # Free Arabic sample for signed-in learners without a paid Self Study plan.
    is_free_sample: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    # Curriculum pilot / central library identity (e.g. MAD-AR-0001)
    external_id: Mapped[str | None] = mapped_column(String(64), nullable=True, unique=True, index=True)
    external_revision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    library_meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Mandatory human gates before publication (Run 01+)
    linguistic_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    educational_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    current_version: Mapped[int] = mapped_column(Integer, default=1)
    cover_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyLessonVersion(Base):
    __tablename__ = "study_lesson_versions"
    __table_args__ = (UniqueConstraint("lesson_id", "version", name="uq_study_lesson_version"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("study_lessons.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(32), default="draft")
    content_json: Mapped[str] = mapped_column(Text)  # pages, metadata
    objectives: Mapped[str | None] = mapped_column(Text, nullable=True)
    change_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyActivity(Base):
    __tablename__ = "study_activities"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("study_lessons.id"), index=True)
    lesson_version: Mapped[int] = mapped_column(Integer, default=1)
    activity_type: Mapped[str] = mapped_column(String(64), index=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    engine: Mapped[str] = mapped_column(String(32), default="custom")  # h5p | custom
    payload_json: Mapped[str] = mapped_column(Text)
    h5p_package_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    max_score: Mapped[int] = mapped_column(Integer, default=100)
    sequence: Mapped[int] = mapped_column(Integer, default=0)
    # When true, activity may appear alone in school library (still carries lesson dependency)
    standalone_available: Mapped[bool] = mapped_column(Boolean, default=False)
    depends_on_lesson: Mapped[bool] = mapped_column(Boolean, default=True)
    estimated_minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyMediaAsset(Base):
    __tablename__ = "study_media_assets"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(String(32), default="image")  # image | audio | h5p | other
    title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_path: Mapped[str] = mapped_column(String(500))
    public_url: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True, index=True)
    provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyContentIndex(Base):
    __tablename__ = "study_content_index"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    source_type: Mapped[str] = mapped_column(String(64), index=True)
    # curriculum | lesson | activity | story | question | image
    source_id: Mapped[str] = mapped_column(String(64), index=True)
    field_name: Mapped[str] = mapped_column(String(64), default="body")
    text_raw: Mapped[str] = mapped_column(Text)
    text_norm: Mapped[str] = mapped_column(Text)
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyGenerationJob(Base):
    __tablename__ = "study_generation_jobs"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    job_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(64), default="lesson")
    status: Mapped[str] = mapped_column(String(32), default="queued", index=True)
    # queued | running | paused | cancelled | failed | completed
    curriculum_entry_id: Mapped[int | None] = mapped_column(
        ForeignKey("study_curriculum_entries.id"), nullable=True
    )
    lesson_id: Mapped[int | None] = mapped_column(ForeignKey("study_lessons.id"), nullable=True)
    progress_pct: Mapped[int] = mapped_column(Integer, default=0)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyGenerationJobStep(Base):
    __tablename__ = "study_generation_job_steps"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("study_generation_jobs.id"), index=True)
    step_key: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32), default="queued")
    attempt: Mapped[int] = mapped_column(Integer, default=0)
    log_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyProviderUsage(Base):
    __tablename__ = "study_provider_usage"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(64), index=True)  # deepseek | recraft
    operation: Mapped[str] = mapped_column(String(64))
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    images: Mapped[int] = mapped_column(Integer, default=0)
    cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), default=Decimal("0"))
    job_id: Mapped[int | None] = mapped_column(ForeignKey("study_generation_jobs.id"), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudySchoolCurriculum(Base):
    __tablename__ = "study_school_curricula"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    academic_year: Mapped[str | None] = mapped_column(String(32), nullable=True)
    age_band: Mapped[str | None] = mapped_column(String(32), nullable=True)
    class_group_id: Mapped[int | None] = mapped_column(ForeignKey("class_groups.id"), nullable=True)
    # Ordered library item refs: [{kind, lesson_id, activity_id?, week?}]
    lesson_ids_json: Mapped[str] = mapped_column(Text, default="[]")
    weeks_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyAssignment(Base):
    """School-owned interactive homework header (private to organisation).

    Ordered content lives on homework_assignments.interactive_items_json when linked,
    or items_json here for study-native assignments.
    """

    __tablename__ = "study_assignments"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    lesson_id: Mapped[int | None] = mapped_column(ForeignKey("study_lessons.id"), nullable=True, index=True)
    homework_assignment_id: Mapped[int | None] = mapped_column(
        ForeignKey("homework_assignments.id"), nullable=True, unique=True
    )
    class_group_id: Mapped[int | None] = mapped_column(ForeignKey("class_groups.id"), nullable=True)
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # [{key, kind, lesson_id, activity_id?, lesson_version, required, title}]
    items_json: Mapped[str] = mapped_column(Text, default="[]")
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    # draft | scheduled | assigned | archived
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    release_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    attempt_limit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    audience_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyItemProgress(Base):
    """Per-student progress for one item inside a school interactive assignment."""

    __tablename__ = "study_item_progress"
    __table_args__ = (
        UniqueConstraint("assignment_id", "student_user_id", "item_key", name="uq_study_item_progress"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("study_assignments.id"), index=True)
    student_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    item_key: Mapped[str] = mapped_column(String(64), index=True)
    status: Mapped[str] = mapped_column(String(32), default="not_started")
    # not_started | in_progress | completed
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyProgress(Base):
    __tablename__ = "study_progress"
    __table_args__ = (UniqueConstraint("user_id", "lesson_id", name="uq_study_progress_user_lesson"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("study_lessons.id"), index=True)
    lesson_version: Mapped[int] = mapped_column(Integer, default=1)
    percent: Mapped[int] = mapped_column(Integer, default=0)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)
    resume_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyAttempt(Base):
    __tablename__ = "study_attempts"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("study_lessons.id"), index=True)
    activity_id: Mapped[int | None] = mapped_column(ForeignKey("study_activities.id"), nullable=True)
    lesson_version: Mapped[int] = mapped_column(Integer, default=1)
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    passed: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    xapi_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyEducationalAsset(Base):
    """Central educational icon/illustration/sound/reward asset (Fluent, Kenney, uploads, Recraft)."""

    __tablename__ = "study_educational_assets"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    asset_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    kind: Mapped[str] = mapped_column(String(32), default="icon", index=True)
    # icon | illustration | sound | reward | ui | character_pose
    name_ar: Mapped[str] = mapped_column(String(200))
    name_en: Mapped[str | None] = mapped_column(String(200), nullable=True)
    category: Mapped[str] = mapped_column(String(64), index=True)
    subcategory: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tags_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    keywords_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_path: Mapped[str] = mapped_column(String(500))
    public_url: Mapped[str] = mapped_column(String(500))
    thumb_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    file_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    source: Mapped[str] = mapped_column(String(64), default="upload")
    # fluent_emoji | kenney | recraft | upload
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    licence: Mapped[str] = mapped_column(String(64), default="unknown")
    copyright_notice: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Soft link to study_characters.id (avoid circular FK with master_asset_id)
    character_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    pose: Mapped[str | None] = mapped_column(String(64), nullable=True)
    expression: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active", index=True)
    # active | archived
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    generation_cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6), nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyCharacter(Base):
    """Fixed Madrasti Arabic educational characters (الشخصيات الثابتة)."""

    __tablename__ = "study_characters"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    character_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name_ar: Mapped[str] = mapped_column(String(100))
    age: Mapped[int] = mapped_column(Integer)
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    personality_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    facial_features_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    hairstyle_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    clothing_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    colour_palette_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Soft link to study_educational_assets.id (circular create order)
    master_asset_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    generation_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider: Mapped[str | None] = mapped_column(String(64), nullable=True)
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    # draft | pending_review | approved | archived
    version: Mapped[int] = mapped_column(Integer, default=1)
    seed: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_generation_cost_usd: Mapped[Decimal] = mapped_column(Numeric(12, 6), default=Decimal("0"))
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyAssetUsage(Base):
    """Tracks where educational assets / characters are referenced."""

    __tablename__ = "study_asset_usage"
    __table_args__ = (
        UniqueConstraint("asset_id", "ref_type", "ref_id", "field_name", name="uq_study_asset_usage"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey("study_educational_assets.id"), index=True)
    character_id: Mapped[int | None] = mapped_column(ForeignKey("study_characters.id"), nullable=True, index=True)
    ref_type: Mapped[str] = mapped_column(String(64), index=True)
    # lesson | activity | homework | curriculum | game
    ref_id: Mapped[str] = mapped_column(String(64), index=True)
    field_name: Mapped[str] = mapped_column(String(64), default="body")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class StudyActivityTemplate(Base):
    """Permanent reusable educational activity template (implementation ≠ content)."""

    __tablename__ = "study_activity_templates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    template_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    title_ar: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(120), index=True, default="الألعاب والمراجعة")
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    age_bands_json: Mapped[str | None] = mapped_column(Text, nullable=True)  # ["4-6","7-9",...]
    engine: Mapped[str] = mapped_column(String(32), default="custom")  # custom | h5p | hybrid
    activity_type: Mapped[str] = mapped_column(String(64), index=True)
    # Maps to StudyActivity.activity_type / native renderer key
    data_schema_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    config_fields_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # {audio?, video?, image?, microphone?, canvas?}
    interaction_rules_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    scoring_rules_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    completion_rules_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    feedback_rules_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    example_payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    preview_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    requirements_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    grading: Mapped[str] = mapped_column(String(32), default="automatic")
    # automatic | completion | manual
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(32), default="active", index=True)
    # active | archived | disabled
    locale: Mapped[str] = mapped_column(String(16), default="ar")
    direction: Mapped[str] = mapped_column(String(8), default="rtl")
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyVisualTeachingTemplate(Base):
    """Permanent visual teaching / explanation layout (separate from game templates)."""

    __tablename__ = "study_visual_teaching_templates"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    template_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    title_ar: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(120), index=True, default="النحو")
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    layout: Mapped[str] = mapped_column(String(64), default="rtl_stacked_cards")
    required_fields_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    schema_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    config_fields_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    example_payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(32), default="active", index=True)
    locale: Mapped[str] = mapped_column(String(16), default="ar")
    direction: Mapped[str] = mapped_column(String(8), default="rtl")
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyAudioClip(Base):
    """Permanent educational Arabic audio library (مكتبة الأصوات التعليمية)."""

    __tablename__ = "study_audio_clips"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    audio_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    title_ar: Mapped[str] = mapped_column(String(300))
    text_raw: Mapped[str] = mapped_column(Text)
    text_vocalised: Mapped[str] = mapped_column(Text)
    # Display text for the student (may differ from TTS input, e.g. أ vs أَلِف)
    display_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Exact string sent to the TTS provider — never mutate educational display text
    tts_input: Mapped[str | None] = mapped_column(Text, nullable=True)
    pronunciation_type: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # letter_name | phonetic_sound | fatha | kasra | damma | story | …
    pronunciation_context: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # connected | stopping | isolated
    # Preserve diacritics for reuse keys — عَلِمَ ≠ عَلَّمَ
    reuse_key: Mapped[str] = mapped_column(String(64), index=True)
    category: Mapped[str] = mapped_column(String(64), index=True, default="القراءة")
    purpose: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # story | reading | vocab | letter | grammar | morphology | dictation | conversation
    language: Mapped[str] = mapped_column(String(16), default="ar")
    provider: Mapped[str] = mapped_column(String(64), default="upload")
    # deepinfra | upload | human
    model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    voice_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    settings_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_path: Mapped[str] = mapped_column(String(500))
    public_url: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    generation_cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True)
    # pending | review | approved | rejected | archived
    evaluation_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewer_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    approved_categories_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Permanent word start/end timings for narration highlighting (تلوين الكلمات)
    word_timings_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # aligned | review | failed | pending | none
    alignment_status: Mapped[str | None] = mapped_column(String(32), nullable=True, default="none")
    version: Mapped[int] = mapped_column(Integer, default=1)
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    replaces_audio_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyVocabularyEntry(Base):
    """Central reusable Arabic vocabulary library (مكتبة المفردات)."""

    __tablename__ = "study_vocabulary_entries"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    vocab_uid: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    word: Mapped[str] = mapped_column(String(200), index=True)
    word_vocalised: Mapped[str | None] = mapped_column(String(200), nullable=True)
    meaning_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    example_sentence: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(120), index=True, default="المفردات")
    root: Mapped[str | None] = mapped_column(String(64), nullable=True)
    singular: Mapped[str | None] = mapped_column(String(200), nullable=True)
    plural: Mapped[str | None] = mapped_column(String(200), nullable=True)
    synonyms_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    antonyms_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    syllables_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    difficulty: Mapped[str | None] = mapped_column(String(32), nullable=True)
    age_band: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    image_asset_id: Mapped[int | None] = mapped_column(
        ForeignKey("study_educational_assets.id"), nullable=True, index=True
    )
    audio_asset_id: Mapped[int | None] = mapped_column(
        ForeignKey("study_educational_assets.id"), nullable=True, index=True
    )
    sense_key: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    # Separate senses of same surface form stay distinct
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    # draft | review | approved | archived
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    meta_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class StudyContentIssue(Base):
    """Content Quality issue tracking for educational lessons."""

    __tablename__ = "study_content_issues"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    lesson_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    external_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    page_ref: Mapped[str | None] = mapped_column(String(120), nullable=True)
    issue_code: Mapped[str] = mapped_column(String(64), index=True)
    severity: Mapped[str] = mapped_column(String(16), default="medium", index=True)
    # critical | high | medium | low | info
    message: Mapped[str] = mapped_column(Text)
    field_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    original_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    suggested_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    review_status: Mapped[str] = mapped_column(String(32), default="open", index=True)
    # open | approved | rejected | edited
    advisory: Mapped[bool] = mapped_column(default=False)
    category_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    revision_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewer_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reviewer_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
