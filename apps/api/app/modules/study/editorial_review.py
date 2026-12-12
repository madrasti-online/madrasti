"""Studio queue membership and private, append-only editorial comments."""

import json
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import JSON, LargeBinary, and_, case, cast, func, literal, not_, select, type_coerce
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import AdminAuditLog, GlobalRole, User
from app.models.study import StudyLesson, StudyLessonVersion
from app.modules.study.access import require_study_admin

Queue = Literal["review", "approved", "published"]
COMMENT_ACTION = "study.lesson.review_comment"


def _queue_expr():
    # MariaDB's default text collation ignores case and trailing spaces; only
    # the actual canonical values convey approval. Unknown/NULL statuses stay visible.
    status = cast(StudyLesson.status, LargeBinary)
    return case(
        (status == cast(literal("approved"), LargeBinary), "approved"),
        (status == cast(literal("published"), LargeBinary), "published"),
        else_="review",
    )


async def studio_lesson_counts(db: AsyncSession) -> dict[str, int]:
    # The Studio lesson library contains *all* StudyLesson rows, not just MAD-AR.
    status = cast(StudyLesson.status, LargeBinary)
    counts = dict((await db.execute(select(status, func.count()).group_by(status))).all())
    total = sum(counts.values())
    approved, published = counts.get(b"approved", 0), counts.get(b"published", 0)
    review = total - approved - published
    audio_review = counts.get(b"review", 0)
    category = cast(StudyLesson.category, LargeBinary)
    listening = category == cast(literal("الاستماع والمحادثة"), LargeBinary)
    parked = and_(
        status != cast(literal("approved"), LargeBinary),
        status != cast(literal("published"), LargeBinary),
        status != cast(literal("review"), LargeBinary),
        status != cast(literal("archived"), LargeBinary),
    )
    silent_review = int(
        (
            await db.execute(
                select(func.count()).select_from(StudyLesson).where(
                    parked, not_(listening), StudyLesson.id != 335
                )
            )
        ).scalar()
        or 0
    )
    return {
        "lessons_total": total,
        "approved": approved,
        "published": published,
        "review": review,
        "draft": counts.get(b"draft", 0),
        "audio_review": audio_review,
        "silent_review": silent_review,
        "holding": review - audio_review - silent_review,
    }


async def locked_lesson(db: AsyncSession, lesson_id: int, expected_queue: Queue | None = None) -> StudyLesson | None:
    lesson = await db.get(StudyLesson, lesson_id, with_for_update=True, populate_existing=True)
    if lesson is not None:
        _check_queue(lesson, expected_queue)
    return lesson


def _check_queue(lesson: StudyLesson, expected: Queue | None) -> None:
    actual = lesson.status if lesson.status in ("approved", "published") else "review"
    if expected is not None and expected != actual:
        raise HTTPException(409, "لم يعد الدرس ضمن القائمة المحددة")


def require_editorial_admin(user: User = Depends(require_study_admin)) -> User:
    # Studio access alone can be granted to a QA/recording account.
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(403, "Platform administrator required")
    return user


class ReviewCommentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    comment: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    return_to_review: bool = False
    request_id: Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9._:-]+$")] | None = None
    expected_queue: Queue | None = None


class ReviewCommentOut(BaseModel):
    id: int
    comment: str
    author_name: str
    created_at: datetime
    returned_to_review: bool


def _history(lesson_id: int):
    return select(AdminAuditLog).where(
        AdminAuditLog.action == COMMENT_ACTION,
        AdminAuditLog.target_type == "study_lesson",
        AdminAuditLog.target_id == str(lesson_id),
    ).order_by(AdminAuditLog.id.desc())


def _comment_out(row: AdminAuditLog) -> ReviewCommentOut:
    data = json.loads(row.details_json)
    # MariaDB DATETIME doesn't retain tzinfo. These entries are always written in UTC.
    return ReviewCommentOut(id=row.id, created_at=row.created_at.replace(tzinfo=timezone.utc),
                            comment=data["comment"], author_name=data["author_name"],
                            returned_to_review=data["returned_to_review"])


def register_editorial_routes(router: APIRouter) -> None:
    @router.get("/studio/lesson-queue")
    async def lesson_queue(
        queue: Queue, db: AsyncSession = Depends(get_db), user: User = Depends(require_study_admin),
    ) -> list[dict]:
        """Complete, lightweight queue index, ordered for forward-only preview navigation."""
        rows = (await db.execute(select(
            StudyLesson.id, StudyLesson.title, StudyLesson.status, StudyLesson.external_id,
            StudyLesson.cover_url, StudyLesson.age_band, StudyLesson.category,
        ).where(_queue_expr() == queue).order_by(StudyLesson.id.desc()))).mappings()
        return [dict(row) for row in rows]

    @router.get("/lessons/{lesson_id}/review-comments")
    async def review_history(
        lesson_id: int, user: User = Depends(require_editorial_admin), db: AsyncSession = Depends(get_db),
    ) -> list[ReviewCommentOut]:
        if await db.scalar(select(StudyLesson.id).where(StudyLesson.id == lesson_id)) is None:
            raise HTTPException(404, "Lesson not found")
        return [_comment_out(row) for row in (await db.scalars(_history(lesson_id))).all()]

    @router.post("/lessons/{lesson_id}/review-comments")
    async def add_review_comment(
        lesson_id: int, body: ReviewCommentIn, request: Request, user: User = Depends(require_editorial_admin),
        db: AsyncSession = Depends(get_db, use_cache=False),
    ) -> ReviewCommentOut:
        # A separate transaction from authentication: under InnoDB REPEATABLE READ the
        # history snapshot must start AFTER acquiring the shared lesson workflow lock.
        # The canonical audit record below is part of the same transaction. Don't
        # let middleware log a second, truncated copy of this note on a successful response.
        request.state.audit_recorded = True
        async with db.begin():
            lesson = await locked_lesson(db, lesson_id)
            if lesson is None:
                raise HTTPException(404, "Lesson not found")
            if body.request_id:
                # Retry keys are scoped to this lesson AND admin. Check before the
                # status guard so a retry after a successful return can replay its receipt.
                prior = await db.scalar(_history(lesson_id).where(
                    AdminAuditLog.actor_id == user.id,
                    type_coerce(AdminAuditLog.details_json, JSON)["request_id"].as_string() == body.request_id,
                ))
                if prior is not None:
                    saved = _comment_out(prior)
                    if saved.comment != body.comment or saved.returned_to_review != body.return_to_review:
                        raise HTTPException(409, "Request ID already used for a different comment")
                    return saved
            _check_queue(lesson, body.expected_queue)
            if body.return_to_review:
                if lesson.status != "approved":
                    raise HTTPException(409, "يمكن إعادة الدرس المعتمد فقط إلى المراجعة")
                version = await db.scalar(select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson_id, StudyLessonVersion.version == lesson.current_version,
                ).with_for_update())
                if version is None:
                    raise HTTPException(409, "Current lesson version not found")
                # Do not rewrite version content, change notes, past versions, or human gates.
                lesson.status = version.status = "review"
            row = AdminAuditLog(
                action=COMMENT_ACTION, target_type="study_lesson", target_id=str(lesson_id),
                actor_id=user.id, actor_email=user.email, method="POST",
                path=f"/modules/study/lessons/{lesson_id}/review-comments",
                summary="Returned lesson to review with comment" if body.return_to_review else "Added lesson review comment",
                created_at=datetime.now(timezone.utc).replace(microsecond=0), status_code=200,
                details_json=json.dumps({
                    "comment": body.comment, "author_name": user.full_name or user.email,
                    "returned_to_review": body.return_to_review, "request_id": body.request_id,
                }, ensure_ascii=False),
            )
            db.add(row)
            await db.flush()
            return _comment_out(row)
