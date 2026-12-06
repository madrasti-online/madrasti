"""Read-only inventory of Arabic Study lessons for Self Study Skills Map."""
from __future__ import annotations

import asyncio
import json
from collections import Counter, defaultdict

from sqlalchemy import func, select

from app.db.session import AsyncSessionLocal
from app.models.study import StudyActivity, StudyCurriculumEntry, StudyLesson, StudyLessonVersion


def _safe_meta(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


async def main() -> None:
    async with AsyncSessionLocal() as db:
        total = (await db.execute(select(func.count()).select_from(StudyLesson))).scalar() or 0
        by_status = dict(
            (await db.execute(select(StudyLesson.status, func.count()).group_by(StudyLesson.status))).all()
        )
        acts = (await db.execute(select(func.count()).select_from(StudyActivity))).scalar() or 0
        ents = (await db.execute(select(func.count()).select_from(StudyCurriculumEntry))).scalar() or 0
        mad = (
            await db.execute(
                select(func.count()).select_from(StudyLesson).where(StudyLesson.external_id.like("MAD-AR-%"))
            )
        ).scalar() or 0
        published = (
            await db.execute(
                select(StudyLesson).where(StudyLesson.status == "published").order_by(StudyLesson.id)
            )
        ).scalars().all()
        # Prefer MAD-AR library for mapping candidates even if draft (report separately)
        mad_lessons = (
            await db.execute(
                select(StudyLesson)
                .where(StudyLesson.external_id.like("MAD-AR-%"))
                .order_by(StudyLesson.external_id)
            )
        ).scalars().all()

        cat_counts: Counter[str] = Counter()
        age_counts: Counter[str] = Counter()
        diff_counts: Counter[str] = Counter()
        level_counts: Counter[str] = Counter()
        primary_skills: Counter[str] = Counter()
        has_audio = 0
        has_prereq = 0
        inventory: list[dict] = []

        for lesson in mad_lessons:
            meta = _safe_meta(lesson.library_meta_json)
            cat = meta.get("category_id") or lesson.category or "unknown"
            level = meta.get("level_id") or "unknown"
            primary = meta.get("primary_skill") or {}
            primary_id = primary.get("id") if isinstance(primary, dict) else None
            objs = meta.get("objectives_ar") or []
            prereqs = meta.get("prerequisite_skills_ar") or []
            audio = bool(meta.get("audio_required") or meta.get("audio_availability"))
            cat_counts[str(cat)] += 1
            age_counts[str(lesson.age_band or "unknown")] += 1
            diff_counts[str(lesson.difficulty or "unknown")] += 1
            level_counts[str(level)] += 1
            if primary_id:
                primary_skills[str(primary_id)[:40]] += 1
            if audio:
                has_audio += 1
            if prereqs:
                has_prereq += 1
            inventory.append(
                {
                    "lesson_id": lesson.id,
                    "external_id": lesson.external_id,
                    "title": lesson.title,
                    "status": lesson.status,
                    "age_band": lesson.age_band,
                    "difficulty": lesson.difficulty,
                    "estimated_minutes": lesson.estimated_minutes,
                    "category_id": cat,
                    "level_id": level,
                    "primary_skill_id": primary_id,
                    "objectives_ar": objs[:5] if isinstance(objs, list) else [],
                    "prerequisite_skills_ar": prereqs[:8] if isinstance(prereqs, list) else [],
                    "linguistic_approved": bool(lesson.linguistic_approved),
                    "educational_approved": bool(lesson.educational_approved),
                    "has_audio_flag": audio,
                }
            )

        # activities per published/mad
        act_by_lesson = Counter()
        if mad_lessons:
            lids = [l.id for l in mad_lessons]
            rows = (
                await db.execute(
                    select(StudyActivity.lesson_id, func.count())
                    .where(StudyActivity.lesson_id.in_(lids))
                    .group_by(StudyActivity.lesson_id)
                )
            ).all()
            act_by_lesson.update({int(a): int(c) for a, c in rows})

        report = {
            "totals": {
                "study_lessons": total,
                "mad_ar_lessons": mad,
                "activities": acts,
                "curriculum_entries": ents,
                "by_status": by_status,
                "published_count": len(published),
                "mad_with_audio_flag": has_audio,
                "mad_with_prereq_meta": has_prereq,
            },
            "mad_ar_distribution": {
                "by_category_id": dict(cat_counts),
                "by_age_band": dict(age_counts),
                "by_difficulty": dict(diff_counts),
                "by_level_id": dict(level_counts),
                "unique_primary_skill_ids": len(primary_skills),
            },
            "published_sample": [
                {
                    "lesson_id": l.id,
                    "external_id": l.external_id,
                    "title": l.title,
                    "age_band": l.age_band,
                    "category": l.category,
                    "status": l.status,
                }
                for l in published[:20]
            ],
            "lessons": inventory,
            "activities_per_lesson_sample": dict(list(act_by_lesson.items())[:30]),
        }
        print(json.dumps({k: v for k, v in report.items() if k != "lessons"}, ensure_ascii=False, indent=2))
        print("---LESSON_COUNT---", len(inventory))
        # write full inventory beside script output for downstream mapping
        out_path = "/tmp/ss_arabic_library_inventory.json"
        try:
            with open(out_path, "w", encoding="utf-8") as f:
                json.dump(report, f, ensure_ascii=False, indent=2)
            print("WROTE", out_path)
        except OSError:
            pass


if __name__ == "__main__":
    asyncio.run(main())
