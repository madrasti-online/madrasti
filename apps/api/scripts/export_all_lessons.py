#!/usr/bin/env python3
"""Export all study lessons (current version content + activities) to one JSON file."""
from __future__ import annotations

import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion


def _loads(raw: str | None, default):
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return default


async def main() -> None:
    out_arg = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/tmp/madrasti_all_lessons_export.json")
    lessons_out = []
    async with AsyncSessionLocal() as db:
        lessons = (
            await db.execute(select(StudyLesson).order_by(StudyLesson.id))
        ).scalars().all()
        for lesson in lessons:
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == lesson.id,
                        StudyLessonVersion.version == (lesson.current_version or 1),
                    )
                )
            ).scalar_one_or_none()
            acts = (
                await db.execute(
                    select(StudyActivity)
                    .where(
                        StudyActivity.lesson_id == lesson.id,
                        StudyActivity.lesson_version == (lesson.current_version or 1),
                    )
                    .order_by(StudyActivity.sequence, StudyActivity.id)
                )
            ).scalars().all()
            content = _loads(ver.content_json if ver else None, {})
            flow = content.get("flow") if isinstance(content, dict) else None
            pages = content.get("pages") if isinstance(content, dict) else None
            activities = []
            for a in acts:
                activities.append(
                    {
                        "id": a.id,
                        "title": a.title,
                        "description": a.description,
                        "activity_type": a.activity_type,
                        "engine": a.engine,
                        "sequence": a.sequence,
                        "max_score": a.max_score,
                        "estimated_minutes": a.estimated_minutes,
                        "standalone_available": a.standalone_available,
                        "depends_on_lesson": a.depends_on_lesson,
                        "h5p_package_path": a.h5p_package_path,
                        "payload": _loads(a.payload_json, {}),
                    }
                )
            lessons_out.append(
                {
                    "id": lesson.id,
                    "slug": lesson.slug,
                    "title": lesson.title,
                    "description": lesson.description,
                    "status": lesson.status,
                    "age_band": lesson.age_band,
                    "category": lesson.category,
                    "proficiency": lesson.proficiency,
                    "difficulty": lesson.difficulty,
                    "estimated_minutes": lesson.estimated_minutes,
                    "external_id": lesson.external_id,
                    "external_revision": lesson.external_revision,
                    "current_version": lesson.current_version,
                    "version_status": ver.status if ver else None,
                    "objectives": ver.objectives if ver else None,
                    "cover_url": lesson.cover_url,
                    "school_distributed": bool(lesson.school_distributed),
                    "linguistic_approved": bool(lesson.linguistic_approved),
                    "educational_approved": bool(lesson.educational_approved),
                    "published_at": lesson.published_at.isoformat()
                    if lesson.published_at
                    else None,
                    "tags": _loads(lesson.tags_json, []),
                    "library_meta": _loads(lesson.library_meta_json, {}),
                    "pages": pages if pages is not None else content,
                    "flow": flow,
                    "content": content,
                    "activities": activities,
                }
            )

    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "lesson_count": len(lessons_out),
        "lessons": lessons_out,
    }
    out_arg.parent.mkdir(parents=True, exist_ok=True)
    out_arg.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {
                "ok": True,
                "path": str(out_arg),
                "lesson_count": len(lessons_out),
                "bytes": out_arg.stat().st_size,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    asyncio.run(main())
