#!/usr/bin/env python3
"""Repair ALL study lesson teaching texts for a clear student reading path.

Images kept. Text/definitions/text_display rewritten from curriculum sources
when available; otherwise best-effort split of existing page text.
"""
from __future__ import annotations

import asyncio
import json
from collections import Counter

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.study import StudyLesson, StudyLessonVersion
from app.modules.study.curriculum_batch_import import resolve_pack_root
from app.modules.study.student_text import (
    build_student_page_fields,
    clear_redundant_alt,
    repair_existing_page,
)


def _load_acts() -> dict[str, dict]:
    root = resolve_pack_root()
    out: dict[str, dict] = {}
    for name in ("batch-001.json", "batch-002.json", "batch-003.json"):
        path = root / "batches" / name
        if not path.is_file():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for act in data.get("activities") or []:
            if act.get("id"):
                out[str(act["id"])] = act
    return out


def _merge_media(old: dict, new_fields: dict, lesson_title: str) -> dict:
    """Keep image/audio from old page; apply clear text fields."""
    out = dict(old)
    for k, v in new_fields.items():
        if v is not None:
            out[k] = v
    # Preserve media
    for k in (
        "image",
        "image_url",
        "audio",
        "audio_url",
        "audio_clip_id",
        "word_timings",
        "alignment_status",
        "id",
    ):
        if old.get(k) not in (None, "", [], {}):
            out[k] = old[k]
    if not out.get("title"):
        out["title"] = lesson_title
    clear_redundant_alt(out, lesson_title)
    return out


async def main() -> None:
    acts = _load_acts()
    stats = Counter()
    samples: list[dict] = []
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
            if not ver:
                stats["no_version"] += 1
                continue
            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                stats["bad_json"] += 1
                continue
            pages = list(content.get("pages") or [])
            if not pages:
                stats["no_pages"] += 1
                continue

            mad = str(lesson.external_id or "")
            act = acts.get(mad)
            changed = False
            new_pages: list = []

            if act:
                fields = build_student_page_fields(act)
                # Page 0 = teaching hero from source
                p0 = pages[0] if isinstance(pages[0], dict) else {"id": "p1"}
                merged0 = _merge_media(p0, fields, lesson.title or "")
                new_pages.append(merged0)
                # Keep extra story scene pages but clear misleading duplicate teaching blobs
                for p in pages[1:]:
                    if not isinstance(p, dict):
                        new_pages.append(p)
                        continue
                    # Scene pages: keep caption/image; drop defs that duplicate page0 body
                    sp = dict(p)
                    body0 = str(merged0.get("text") or "").strip()
                    if str(sp.get("text") or "").strip() == body0 and len(pages) > 2:
                        # later scenes shouldn't repeat full passage — leave as-is if short caption
                        pass
                    # Strip النص / duplicate instruction cards on scene pages
                    defs = []
                    for d in sp.get("definitions") or []:
                        if not isinstance(d, dict):
                            continue
                        lab = str(d.get("label") or "").strip()
                        if lab in ("النص", "نص", "الجملة"):
                            continue
                        defs.append(d)
                    if defs != (sp.get("definitions") or []):
                        sp["definitions"] = defs
                    clear_redundant_alt(sp, lesson.title or "")
                    if not sp.get("text_display"):
                        sp["text_display"] = "paragraph"
                    new_pages.append(sp)
                stats["from_curriculum"] += 1
                changed = True
            else:
                for i, p in enumerate(pages):
                    if not isinstance(p, dict):
                        new_pages.append(p)
                        continue
                    fixed = repair_existing_page(p, lesson_title=lesson.title or "")
                    new_pages.append(fixed)
                    changed = True
                stats["from_heuristic"] += 1

            if changed:
                before = ""
                if isinstance(pages[0], dict):
                    before = str(pages[0].get("text") or "")[:160]
                after = str(new_pages[0].get("text") or "")[:160] if isinstance(new_pages[0], dict) else ""
                content["pages"] = new_pages
                # Sync library_meta student fields when we have act
                if act:
                    meta = content.get("library_meta") if isinstance(content.get("library_meta"), dict) else {}
                    if act.get("passage_ar"):
                        meta["passage_ar"] = act.get("passage_ar")
                    meta["instruction_ar"] = act.get("instruction_ar")
                    meta["explanation_ar"] = act.get("explanation_ar")
                    content["library_meta"] = meta
                ver.content_json = json.dumps(content, ensure_ascii=False)
                stats["patched"] += 1
                if len(samples) < 12 or "إثبات" in (lesson.title or "") or lesson.id in (11, 12, 126):
                    samples.append(
                        {
                            "id": lesson.id,
                            "title": lesson.title,
                            "external_id": mad,
                            "before": before,
                            "after": after,
                            "defs": [
                                d.get("label")
                                for d in (new_pages[0].get("definitions") or [])
                                if isinstance(d, dict)
                            ]
                            if isinstance(new_pages[0], dict)
                            else [],
                            "text_display": new_pages[0].get("text_display")
                            if isinstance(new_pages[0], dict)
                            else None,
                        }
                    )

        await db.commit()

    print(json.dumps({"stats": dict(stats), "samples": samples}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
