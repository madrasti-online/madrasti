#!/usr/bin/env python3
"""Offline / DB lesson-by-lesson content quality audit.

Usage (offline export):
  python scripts/audit_all_lessons_quality.py --export path/to/export.json --out path/to/report.json

Usage (API DB):
  cd apps/api && PYTHONPATH=. .venv/bin/python scripts/audit_all_lessons_quality.py --db --out /tmp/audit.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path


def load_source_acts() -> dict[str, dict]:
    roots = [
        Path(__file__).resolve().parents[3] / "content" / "madrasti-curriculum-pilot",
        Path("/www/madrasti/content/madrasti-curriculum-pilot"),
    ]
    out: dict[str, dict] = {}
    for root in roots:
        if not root.is_dir():
            continue
        for name in ("batch-001.json", "batch-002.json", "batch-003.json"):
            path = root / "batches" / name
            if not path.is_file():
                continue
            data = json.loads(path.read_text(encoding="utf-8"))
            for act in data.get("activities") or []:
                if act.get("id"):
                    out[str(act["id"])] = act
        break
    return out


def audit_lessons(lessons: list[dict], source_acts: dict[str, dict]) -> dict:
    api_root = Path(__file__).resolve().parents[1]
    if str(api_root) not in sys.path:
        sys.path.insert(0, str(api_root))
    try:
        from app.modules.study.content_quality import check_lesson, summarize_reports
        from app.modules.study.content_schemas import resolve_category_id
    except Exception:
        from scripts._import_study_lib import load_quality_stack

        stack = load_quality_stack(api_root)
        check_lesson = stack["content_quality"].check_lesson
        summarize_reports = stack["content_quality"].summarize_reports
        resolve_category_id = stack["content_schemas"].resolve_category_id

    reports = []
    by_category: dict[str, list[dict]] = {}
    for lesson in lessons:
        ext = lesson.get("external_id")
        src = source_acts.get(str(ext)) if ext else None
        report = check_lesson(lesson, source_act=src)
        reports.append(report)
        cid = report.get("category_id") or resolve_category_id(lesson.get("category"), library_meta=lesson.get("library_meta") or {}) or "unknown"
        by_category.setdefault(cid, []).append(
            {
                "lesson_id": lesson.get("id"),
                "external_id": ext,
                "title": lesson.get("title"),
                "blocking_count": report.get("blocking_count"),
                "issue_count": report.get("issue_count"),
                "codes": [i["code"] for i in report.get("issues") or []],
            }
        )

    summary = summarize_reports(reports)
    # One representative per category for human verification checklist
    representatives = {}
    for cid, rows in by_category.items():
        rows_sorted = sorted(rows, key=lambda r: (-(r["blocking_count"] or 0), r["lesson_id"] or 0))
        representatives[cid] = rows_sorted[0] if rows_sorted else None

    return {
        "summary": summary,
        "by_category": {k: {"count": len(v), "blocking": sum(1 for r in v if (r["blocking_count"] or 0) > 0)} for k, v in by_category.items()},
        "representatives": representatives,
        "reports": reports,
    }


async def load_from_db() -> list[dict]:
    from sqlalchemy import select
    from app.db.session import AsyncSessionLocal
    from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion

    lessons_out = []
    async with AsyncSessionLocal() as db:
        lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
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
            try:
                content = json.loads(ver.content_json if ver else "{}")
            except json.JSONDecodeError:
                content = {}
            try:
                meta = json.loads(lesson.library_meta_json or "{}")
            except json.JSONDecodeError:
                meta = {}
            activities = []
            for a in acts:
                try:
                    payload = json.loads(a.payload_json or "{}")
                except json.JSONDecodeError:
                    payload = {}
                activities.append(
                    {
                        "id": a.id,
                        "title": a.title,
                        "activity_type": a.activity_type,
                        "payload": payload,
                    }
                )
            lessons_out.append(
                {
                    "id": lesson.id,
                    "title": lesson.title,
                    "external_id": lesson.external_id,
                    "category": lesson.category,
                    "status": lesson.status,
                    "objectives": ver.objectives if ver else None,
                    "linguistic_approved": lesson.linguistic_approved,
                    "educational_approved": lesson.educational_approved,
                    "library_meta": meta,
                    "content": content,
                    "activities": activities,
                }
            )
    return lessons_out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--export", type=Path, help="Path to madrasti_all_lessons_export.json")
    ap.add_argument("--db", action="store_true", help="Load from configured API database")
    ap.add_argument("--out", type=Path, required=True)
    args = ap.parse_args()

    source_acts = load_source_acts()
    if args.db:
        lessons = asyncio.run(load_from_db())
    elif args.export:
        data = json.loads(args.export.read_text(encoding="utf-8"))
        lessons = data.get("lessons") or []
    else:
        print("Provide --export or --db", file=sys.stderr)
        return 2

    result = audit_lessons(lessons, source_acts)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    s = result["summary"]
    print(
        json.dumps(
            {
                "ok": True,
                "out": str(args.out),
                "lesson_count": s.get("lesson_count"),
                "blocking_lessons": s.get("blocking_lessons"),
                "clean_lessons": s.get("clean_lessons"),
                "top_issues": list((s.get("issues_by_code") or {}).items())[:12],
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
