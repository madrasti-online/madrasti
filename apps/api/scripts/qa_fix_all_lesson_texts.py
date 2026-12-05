#!/usr/bin/env python3
"""QA + auto-fix student teaching text for EVERY study lesson.

Run on the API host:
  cd /www/madrasti/apps/api && PYTHONPATH=. .venv/bin/python scripts/qa_fix_all_lesson_texts.py

Exit code 0 = all lessons pass. Non-zero = remaining failures listed.
"""
from __future__ import annotations

import asyncio
import json
import re
import sys
from collections import Counter
from typing import Any

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.curriculum_batch_import import resolve_pack_root
from app.modules.study.student_text import (
    build_student_page_fields,
    clear_redundant_alt,
    norm,
    repair_existing_page,
    _is_imperative,
    _is_teacher_meta,
)

BRIEF_MARKERS = ("رسم كرتوني", "بلا أي نص أو حروف", "خلفية بسيطة، بلا أي نص")


def load_acts() -> dict[str, dict]:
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


def collect_answer_texts(content: dict, activities: list[StudyActivity], act_src: dict | None) -> set[str]:
    answers: set[str] = set()

    def add(s: str) -> None:
        t = norm(s)
        if t and len(t) >= 3:
            answers.add(t)

    # From DB activities
    for a in activities:
        try:
            payload = json.loads(a.payload_json or "{}")
        except json.JSONDecodeError:
            payload = {}
        for q in payload.get("questions") or []:
            if not isinstance(q, dict):
                continue
            correct = {str(x) for x in (q.get("correct_option_ids") or [])}
            for opt in q.get("options") or []:
                if isinstance(opt, dict) and (not correct or str(opt.get("id")) in correct):
                    add(str(opt.get("text") or ""))
        for key in ("answer", "answers", "correct"):
            val = payload.get(key)
            if isinstance(val, str):
                add(val)
            elif isinstance(val, list):
                for x in val:
                    if isinstance(x, str):
                        add(x)
                    elif isinstance(x, dict):
                        add(str(x.get("text") or x.get("label") or ""))

    # From curriculum source
    if act_src:
        for q in act_src.get("questions") or []:
            if not isinstance(q, dict):
                continue
            correct = {str(x) for x in (q.get("correct_option_ids") or [])}
            for opt in q.get("options") or []:
                if isinstance(opt, dict) and (not correct or str(opt.get("id")) in correct):
                    add(str(opt.get("text") or ""))
    return answers


def page0(content: dict) -> dict:
    pages = content.get("pages") or []
    if pages and isinstance(pages[0], dict):
        return pages[0]
    return {}


def qa_page(
    *,
    lesson: StudyLesson,
    page: dict,
    answers: set[str],
    act_src: dict | None,
) -> list[str]:
    errors: list[str] = []
    text = norm(str(page.get("text") or ""))
    sentence = norm(str(page.get("sentence") or ""))
    defs = [d for d in (page.get("definitions") or []) if isinstance(d, dict)]
    labels = [norm(str(d.get("label") or "")) for d in defs]
    def_texts = [norm(str(d.get("text") or "")) for d in defs]

    instr = ""
    for d in defs:
        lab = norm(str(d.get("label") or ""))
        if lab in ("التعليمات", "تعليمات"):
            instr = norm(str(d.get("text") or ""))
            break

    has_obj = any(l == "هدف" or l.startswith("هدف") for l in labels)

    # --- hard student-clarity rules ---
    if any(m in text for m in BRIEF_MARKERS):
        errors.append("image_brief_in_body")
    # Never ship Urdu Arabic full stop in student Arabic
    if "۔" in str(page.get("text") or "") or "۔" in str(page.get("sentence") or ""):
        errors.append("urdu_full_stop_in_arabic_text")
    if _is_teacher_meta(text) or any(_is_teacher_meta(t) for t in def_texts):
        errors.append("teacher_meta_visible")
    # Scrub path: treat as auto-fixable via rebuild
    if "۔" in str(page.get("text") or ""):
        pass
    if any(l in ("النص", "نص") for l in labels):
        for d in defs:
            if norm(str(d.get("label") or "")) in ("النص", "نص"):
                if norm(str(d.get("text") or "")) in (text, sentence, ""):
                    errors.append("nass_duplicates_body")
                    break

    if text and instr and text == instr:
        errors.append("body_equals_instruction")
    title = lesson.title or ""
    if (
        text
        and _is_imperative(text)
        and len(text) < 80
        and not (act_src and act_src.get("passage_ar"))
        and "H5P" not in title
        and "مختبر" not in title
    ):
        errors.append("body_is_only_imperative")

    # Instruction required when there is teachable content or activities
    if (text or answers) and not instr and lesson.external_id:
        errors.append("missing_instruction")
    if lesson.external_id and not has_obj:
        errors.append("missing_objective")

    # "اقرأ النص" requires a real teaching body
    if instr and ("النص" in instr or "نَصّ" in instr or "نَصَّ" in instr):
        if not text or len(text) < 12:
            errors.append("instruction_says_read_text_but_no_body")

    # Spoiler: hero is basically the answer key (not teaching prose that happens to
    # include the same words as options).
    if text and answers:
        lines = [norm(x) for x in re.split(r"[\n\r]+", str(page.get("text") or "")) if norm(x)]
        teach_hint = re.compile(
            r"(هو|هي|يعني|يمتد|يمتاز|نشتق|يدل|تتكون|مثل|كان|تكون|نزن|نمد|جملة|الشعر|الأدب)",
            re.UNICODE,
        )
        if lines:
            pure_answers = [
                ln
                for ln in lines
                if ln in answers and not teach_hint.search(ln) and len(ln) <= 70
            ]
            allow = ("إثبات" in title and "نفي" in title)
            if not allow and pure_answers and len(pure_answers) >= max(2, len(lines) - 1):
                errors.append("hero_spoils_quiz_answers")

    # Mash: long body that equals explanation but still includes instruction wording
    if instr and text and instr in text and text != instr and len(text) < 160:
        errors.append("instruction_embedded_in_body")

    # Empty teaching for MAD-AR exercises that have explanation/passage in source
    if act_src:
        passage = str(act_src.get("passage_ar") or "").strip()
        expl = norm(str(act_src.get("explanation_ar") or ""))
        if (passage or (expl and not _is_imperative(expl))) and not text:
            errors.append("missing_body_despite_source")
        # Body should not be blank while source has content
        if passage and text and norm(passage)[:40] not in norm(text) and norm(text)[:40] not in norm(passage):
            # story/passage lessons must keep passage as hero
            if str(act_src.get("content_type") or "") in ("story", "reading") or passage:
                if "تمييز" not in (lesson.title or ""):
                    # soft: only flag when clearly wrong (answer spoil already caught)
                    if text in answers:
                        errors.append("passage_replaced_by_answer")
        # Stories/reading: multi-sentence passages must not render as one mashed line
        if passage:
            src_stops = len(re.findall(r"[\.!\؟\?۔]", passage))
            live_breaks = text.count("\n") + len(re.findall(r"[\.!\؟\?۔]", str(page.get("text") or "")))
            if src_stops >= 2 and "\n" not in str(page.get("text") or "") and str(page.get("text_display") or "") == "paragraph":
                errors.append("story_passage_mashed_no_line_breaks")
            elif src_stops >= 2 and live_breaks < 2:
                errors.append("story_passage_lost_sentence_stops")

    if not page.get("text_display") and text:
        errors.append("missing_text_display")

    alt = norm(str(page.get("image_alt") or ""))
    page_title = norm(str(page.get("title") or lesson.title or ""))
    if alt and alt == page_title:
        errors.append("alt_equals_title")

    note = norm(str(page.get("note") or ""))
    if note and note == text:
        errors.append("note_duplicates_body")
    if note and note == instr:
        errors.append("note_duplicates_instruction")
    if note and any(m in note for m in BRIEF_MARKERS):
        errors.append("image_brief_in_note")

    return sorted(set(errors))


def merge_media(old: dict, fields: dict, lesson_title: str) -> dict:
    out = dict(old)
    for k, v in fields.items():
        if v is not None:
            out[k] = v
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
    # Drop broken category-cover placeholders (404 empty boxes in the player)
    for k in ("image", "image_url"):
        url = str(out.get(k) or "")
        if "category-covers/" in url or url.endswith("/rhetoric.jpg"):
            out[k] = ""
    if not out.get("title"):
        out["title"] = lesson_title
    clear_redundant_alt(out, lesson_title)
    # Never keep spoiling note
    if norm(str(out.get("note") or "")) == norm(str(out.get("text") or "")):
        out["note"] = ""
    return out


async def main() -> int:
    acts = load_acts()
    stats = Counter()
    failures: list[dict[str, Any]] = []
    fixed_ids: list[int] = []

    async with AsyncSessionLocal() as db:
        lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
        for lesson in lessons:
            stats["lessons"] += 1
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
                failures.append({"id": lesson.id, "title": lesson.title, "errors": ["bad_json"]})
                continue

            activities = (
                await db.execute(
                    select(StudyActivity).where(
                        StudyActivity.lesson_id == lesson.id,
                        StudyActivity.lesson_version == (lesson.current_version or 1),
                    )
                )
            ).scalars().all()

            mad = str(lesson.external_id or "")
            act_src = acts.get(mad)
            answers = collect_answer_texts(content, list(activities), act_src)
            pages = list(content.get("pages") or [])
            if not pages or not isinstance(pages[0], dict):
                # synthesize empty page for MAD-AR
                if act_src:
                    pages = [{"id": "p1"}]
                else:
                    stats["no_pages"] += 1
                    continue

            p0 = pages[0]
            errs = qa_page(lesson=lesson, page=p0, answers=answers, act_src=act_src)
            if errs:
                stats["failed_before"] += 1

            # Always rebuild student text from curriculum source when available,
            # so layout improvements apply to every MAD-AR lesson — not only failures.
            rebuilt = False
            if act_src:
                fields = build_student_page_fields(act_src)
                pages[0] = merge_media(p0, fields, lesson.title or "")
                new_pages = [pages[0]]
                for p in pages[1:]:
                    if not isinstance(p, dict):
                        new_pages.append(p)
                        continue
                    sp = dict(p)
                    if any(m in str(sp.get("text") or "") for m in BRIEF_MARKERS):
                        sp["text"] = ""
                        sp["sentence"] = ""
                    if any(m in str(sp.get("note") or "") for m in BRIEF_MARKERS):
                        sp["note"] = ""
                    defs = []
                    for d in sp.get("definitions") or []:
                        if not isinstance(d, dict):
                            continue
                        if norm(str(d.get("label") or "")) in ("النص", "نص", "الجملة"):
                            continue
                        defs.append(d)
                    sp["definitions"] = defs
                    if not sp.get("text_display"):
                        sp["text_display"] = "paragraph"
                    clear_redundant_alt(sp, lesson.title or "")
                    new_pages.append(sp)
                pages = new_pages
                meta = content.get("library_meta") if isinstance(content.get("library_meta"), dict) else {}
                if act_src.get("passage_ar"):
                    meta["passage_ar"] = act_src.get("passage_ar")
                meta["instruction_ar"] = act_src.get("instruction_ar")
                meta["explanation_ar"] = act_src.get("explanation_ar")
                content["library_meta"] = meta
                rebuilt = True
            elif errs:
                pages[0] = repair_existing_page(p0, lesson_title=lesson.title or "")
                for i in range(1, len(pages)):
                    if isinstance(pages[i], dict):
                        pages[i] = repair_existing_page(pages[i], lesson_title=lesson.title or "")
                rebuilt = True

            if rebuilt:
                content["pages"] = pages
                ver.content_json = json.dumps(content, ensure_ascii=False)
                fixed_ids.append(lesson.id)
                stats["auto_fixed"] += 1

            # Final QA after rebuild
            answers2 = collect_answer_texts(content, list(activities), act_src)
            errs2 = qa_page(lesson=lesson, page=pages[0], answers=answers2, act_src=act_src)
            if errs2:
                failures.append(
                    {
                        "id": lesson.id,
                        "title": lesson.title,
                        "external_id": mad,
                        "before": errs,
                        "after": errs2,
                        "text": str(pages[0].get("text") or "")[:180],
                    }
                )
                stats["failed_after"] += 1
            else:
                stats["passed_final"] += 1

        await db.commit()

    report = {
        "stats": dict(stats),
        "fixed_count": len(fixed_ids),
        "remaining_failures": failures,
    }
    out_path = "/tmp/qa_lesson_texts_report.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    print(json.dumps({"stats": report["stats"], "remaining": len(failures), "report": out_path}, ensure_ascii=False, indent=2))
    if failures:
        print("\nREMAINING FAILURES:")
        for f in failures[:40]:
            print(f"  L{f['id']} {f.get('title')}: {f.get('after') or f.get('errors')} | {f.get('text','')[:100]}")
        if len(failures) > 40:
            print(f"  ... +{len(failures)-40} more")
        return 1
    print("\nALL LESSONS PASSED student-text QA")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
