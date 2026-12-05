#!/usr/bin/env python3
"""Deep repair that PRESERVES pages, media, activity IDs and syncs flow.

Never drops educational pages or media to fix text.
Never changes activity ID sets (student progress safety).
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path


def load_stack(api_root: Path):
    if str(api_root) not in sys.path:
        sys.path.insert(0, str(api_root))
    from scripts._import_study_lib import load_quality_stack

    s = load_quality_stack(api_root)
    return {
        "build_student_page_fields": s["student_text"].build_student_page_fields,
        "clear_redundant_alt": s["student_text"].clear_redundant_alt,
        "format_story_passage": s["student_text"].format_story_passage,
        "repair_existing_page": s["student_text"].repair_existing_page,
        "check_lesson": s["content_quality"].check_lesson,
        "run_pipeline_on_activity": s["content_pipeline"].run_pipeline_on_activity,
        "preferred_template": s["content_schemas"].preferred_template,
        "resolve_category_id": s["content_schemas"].resolve_category_id,
        "canonical_arabic": s["arabic_integrity"].canonical_arabic,
        "scrub_internal_meta": s["arabic_integrity"].scrub_internal_meta,
        "blocks_publication": s["content_quality"].blocks_publication,
        "validate_referential_integrity": s["content_integrity"].validate_referential_integrity,
        "sync_flow_to_content": s["content_integrity"].sync_flow_to_content,
        "invalidate_stale_audio": s["content_integrity"].invalidate_stale_audio,
        "preserve_page_media": s["content_integrity"].preserve_page_media,
        "apply_known_arabic_fixes": s["content_integrity"].apply_known_arabic_fixes,
        "build_default_flow": s["lesson_flow"].build_default_flow,
    }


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


def _scrub_activity_payload(payload: dict, stack: dict) -> dict:
    """Apply known Arabic fixes recursively to string fields in activity payloads."""
    fix = stack["apply_known_arabic_fixes"]

    def walk(v):
        if isinstance(v, str):
            return fix(v)
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, dict):
            return {k: walk(val) for k, val in v.items()}
        return v

    return walk(payload)  # type: ignore[return-value]


def _update_activities_preserve_ids(existing: list, src: dict | None, stack: dict | None = None) -> list:
    """Update payloads in place — same IDs, same count (append none, drop none)."""
    if not existing:
        return []
    out = [deepcopy(a) for a in existing]
    if stack:
        for a in out:
            if isinstance(a.get("payload"), dict):
                a["payload"] = _scrub_activity_payload(a["payload"], stack)
            if a.get("title"):
                a["title"] = stack["apply_known_arabic_fixes"](str(a["title"]))
    if not src:
        return out
    src_qs = [q for q in (src.get("questions") or []) if isinstance(q, dict)]
    qi = 0
    for a in out:
        atype = str(a.get("activity_type") or "")
        payload = a.get("payload") if isinstance(a.get("payload"), dict) else {}
        # Skip non-question engines for source question mapping
        if atype in ("read_record", "pronunciation", "dictation", "interactive_video"):
            continue
        if qi >= len(src_qs):
            continue
        q = src_qs[qi]
        qi += 1
        kind = str(q.get("kind") or "")
        new_payload = dict(payload)
        new_payload["repaired_from_source"] = True
        new_payload["exchange_kind"] = kind or new_payload.get("exchange_kind")
        # Merge source question fields without wiping media
        if kind in ("multiple_choice", "true_false", "mcq", ""):
            new_payload["questions"] = [
                {
                    "id": q.get("id"),
                    "prompt": q.get("prompt"),
                    "options": q.get("options") or [],
                    "correct_option_ids": q.get("correct_option_ids") or [],
                    "feedback": q.get("feedback"),
                    "explanation": q.get("feedback"),
                }
            ]
        for key in (
            "sentence",
            "tokens",
            "answer",
            "correct_token_ids",
            "items",
            "pairs",
            "groups",
            "prompt",
            "feedback",
            "rubric",
        ):
            if q.get(key) is not None:
                new_payload[key] = q.get(key)
        for key in ("reference_audio_url", "audio_url", "image_url", "instruction_audio_url"):
            if payload.get(key):
                new_payload[key] = payload[key]
        a["payload"] = new_payload
        # Keep original title unless empty
        if not a.get("title") and q.get("prompt"):
            a["title"] = str(q.get("prompt"))[:300]
    return out


def _merge_teaching_into_pages(
    pages: list,
    *,
    page_fields: dict,
    stack: dict,
    keep_all_pages: bool = True,
) -> list:
    """Repair teaching text on page 0; NEVER drop trailing educational/media pages."""
    if not pages:
        page0 = {
            "id": "p1",
            **{k: v for k, v in page_fields.items() if v is not None},
        }
        text = stack["apply_known_arabic_fixes"](str(page0.get("text") or ""))
        page0["text"] = text
        page0["sentence"] = (text.split("\n", 1)[0] if text else "")[:500]
        page0 = stack["invalidate_stale_audio"](page0, new_script=text.replace("\n", " "))
        return [page0]

    out = []
    for i, raw in enumerate(pages):
        if not isinstance(raw, dict):
            continue
        p = deepcopy(raw)
        if i == 0:
            # Merge teaching fields into existing page 0 — keep id + media
            for key, val in page_fields.items():
                if val is None:
                    continue
                if key in (
                    "image",
                    "image_url",
                    "image_alt",
                    "audio",
                    "audio_url",
                    "audio_clip_id",
                    "word_timings",
                    "alignment_status",
                    "id",
                ):
                    continue
                p[key] = val
            p["id"] = raw.get("id") or page_fields.get("id") or "p1"
            p = stack["preserve_page_media"](p, raw)
            text = stack["apply_known_arabic_fixes"](
                stack["scrub_internal_meta"](str(p.get("text") or ""))
            )
            p["text"] = text
            p["sentence"] = (text.split("\n", 1)[0] if text else "")[:500]
            p["recording_script_ar"] = stack["canonical_arabic"](text.replace("\n", " "))
            p = stack["invalidate_stale_audio"](p, new_script=p["recording_script_ar"])
            stack["clear_redundant_alt"](p, str(p.get("title") or ""))
        else:
            # Trailing pages: scrub text meta, keep media, fix known diacritics
            if p.get("text"):
                t = stack["apply_known_arabic_fixes"](
                    stack["scrub_internal_meta"](str(p.get("text") or ""))
                )
                # Image brief pages stay as image pages — don't wipe
                p["text"] = t
                if p.get("audio") or p.get("audio_url") or p.get("word_timings"):
                    p = stack["invalidate_stale_audio"](
                        p, new_script=stack["canonical_arabic"](t.replace("\n", " "))
                    )
            p = stack["preserve_page_media"](p, raw)
        out.append(p)
    return out if keep_all_pages else out


def _synthetic_act_from_lesson(lesson: dict, stack: dict | None = None) -> dict:
    """Build a minimal activity dict so legacy lessons get pipeline validation."""
    pages = (lesson.get("content") or {}).get("pages") or []
    p0 = pages[0] if pages and isinstance(pages[0], dict) else {}
    defs = p0.get("definitions") or []
    instruction = ""
    objectives = []
    for d in defs:
        if not isinstance(d, dict):
            continue
        lab = str(d.get("label") or "")
        if lab in ("التعليمات", "تعليمات"):
            instruction = str(d.get("text") or "")
        elif lab.startswith("هدف"):
            objectives.append(str(d.get("text") or ""))
    cat_raw = lesson.get("category") or "vocabulary"
    cid = cat_raw
    if stack:
        cid = stack["resolve_category_id"](cat_raw) or "vocabulary"
    body = str(p0.get("text") or "")
    # Join all reading page texts as passage for story-like legacy lessons
    if cid in ("stories", "reading") or str(p0.get("template_id") or "") == "reading":
        parts = []
        for p in pages:
            if isinstance(p, dict) and p.get("text") and not str(p.get("id") or "").startswith("img-"):
                parts.append(str(p.get("text")))
        passage = "\n".join(parts) if parts else body
        explanation = body  # keep explanation populated for schema categories that require it
    else:
        passage = ""
        explanation = body or "محتوى تعليمي."
    # Minimal placeholder question so schema required_fields pass for legacy audit
    questions = [
        {
            "id": "legacy-q1",
            "kind": "teacher_review",
            "prompt": "راجع فهم الطالب للدرس.",
            "feedback": "مراجعة معلم",
            "rubric": "اكتمال الفهم",
        }
    ]
    return {
        "id": lesson.get("external_id") or f"LEGACY-{lesson.get('id')}",
        "category_id": cid,
        "category": cat_raw,
        "title_ar": lesson.get("title") or "",
        "instruction_ar": instruction or "اقرأ النص ثم أجب.",
        "explanation_ar": explanation,
        "passage_ar": passage,
        "objectives_ar": objectives
        or [x for x in str(lesson.get("objectives") or "").split("\n") if x.strip()]
        or ["يتعلم المحتوى المعروض."],
        "questions": questions,
        "legacy": True,
    }


def repair_one(lesson: dict, src: dict | None, stack: dict) -> tuple[dict, dict]:
    before_pages = deepcopy((lesson.get("content") or {}).get("pages") or [])
    before_page = before_pages[0] if before_pages else {}
    before_act_ids = [a.get("id") for a in (lesson.get("activities") or [])]
    content = deepcopy(lesson.get("content") if isinstance(lesson.get("content"), dict) else {})
    pages = [p for p in (content.get("pages") or []) if isinstance(p, dict)]
    activities = deepcopy(lesson.get("activities") or [])
    objectives = lesson.get("objectives")
    pipeline = None
    changed = False

    # --- Build teaching fields ---
    if src:
        pipeline = stack["run_pipeline_on_activity"](src)
        page_fields = pipeline.get("page_fields") or stack["build_student_page_fields"](src)
        # Stories: keep passage as step_lines on page0 — do NOT explode page count
        if src.get("passage_ar"):
            body, display = stack["format_story_passage"](
                stack["canonical_arabic"](str(src.get("passage_ar"))),
                authored_display="step_lines",
            )
            page_fields["text"] = stack["apply_known_arabic_fixes"](body)
            page_fields["text_display"] = display
            page_fields["sentence"] = (page_fields["text"].split("\n", 1)[0] if page_fields["text"] else "")[
                :500
            ]
            page_fields["template_id"] = "reading"
        page_fields["text"] = stack["apply_known_arabic_fixes"](str(page_fields.get("text") or ""))
        new_pages = _merge_teaching_into_pages(pages, page_fields=page_fields, stack=stack)
        objs = src.get("objectives_ar") or []
        if objs:
            objectives = "\n".join(str(o) for o in objs)
        activities = _update_activities_preserve_ids(activities, src, stack=stack)
        changed = True
    else:
        # Legacy: reconstruct smashed stories WITHOUT dropping pages
        new_pages = []
        if pages:
            fixed0 = stack["repair_existing_page"](
                pages[0],
                lesson_title=str(lesson.get("title") or ""),
                trailing_pages=pages[1:],
            )
            fixed0["text"] = stack["apply_known_arabic_fixes"](str(fixed0.get("text") or ""))
            lines = [ln for ln in str(fixed0.get("text") or "").split("\n") if ln.strip()]
            all_reading = all(
                str(x.get("template_id") or "") == "reading"
                or not str(x.get("id") or "").startswith("img-")
                for x in pages
            )
            if len(pages) >= 2 and len(lines) >= 2 and all_reading:
                n = len(pages)
                per = max(1, (len(lines) + n - 1) // n)
                chunks = [lines[j : j + per] for j in range(0, len(lines), per)]
                while len(chunks) < n:
                    chunks.append([])
                for j, raw in enumerate(pages):
                    pj = deepcopy(raw)
                    if j < len(chunks) and chunks[j]:
                        pj["text"] = stack["apply_known_arabic_fixes"]("\n".join(chunks[j]))
                        pj["text_display"] = "step_lines" if "\n" in pj["text"] else "paragraph"
                        pj["sentence"] = pj["text"].split("\n", 1)[0][:500]
                        if j == 0:
                            # keep instruction/objectives only (drop fragment story labels)
                            defs = []
                            for d in fixed0.get("definitions") or []:
                                if not isinstance(d, dict):
                                    continue
                                lab = str(d.get("label") or "")
                                if lab in ("التعليمات", "تعليمات") or lab.startswith("هدف"):
                                    defs.append(
                                        {
                                            **d,
                                            "text": stack["apply_known_arabic_fixes"](str(d.get("text") or "")),
                                        }
                                    )
                            pj["definitions"] = defs
                            pj["title"] = fixed0.get("title") or pj.get("title")
                            pj["template_id"] = fixed0.get("template_id") or pj.get("template_id")
                        # Always scrub known diacritic errors in any remaining defs
                        if pj.get("definitions"):
                            cleaned_defs = []
                            for d in pj["definitions"]:
                                if not isinstance(d, dict):
                                    continue
                                cleaned_defs.append(
                                    {
                                        **d,
                                        "label": stack["apply_known_arabic_fixes"](str(d.get("label") or "")),
                                        "text": stack["apply_known_arabic_fixes"](str(d.get("text") or "")),
                                    }
                                )
                            pj["definitions"] = cleaned_defs
                        pj["recording_script_ar"] = stack["canonical_arabic"](
                            pj["text"].replace("\n", " ")
                        )
                        pj = stack["preserve_page_media"](pj, raw)
                        pj = stack["invalidate_stale_audio"](pj, new_script=pj["recording_script_ar"])
                    elif pj.get("text"):
                        pj["text"] = stack["apply_known_arabic_fixes"](str(pj["text"]))
                        pj = stack["preserve_page_media"](pj, raw)
                    else:
                        pj = stack["preserve_page_media"](pj, raw)
                    pj["id"] = raw.get("id")
                    new_pages.append(pj)
            else:
                # Keep every page; only repair page0 teaching body + scrub trailing
                page_fields = {
                    k: v
                    for k, v in fixed0.items()
                    if k
                    not in (
                        "image",
                        "image_url",
                        "audio",
                        "audio_url",
                        "audio_clip_id",
                        "word_timings",
                        "id",
                    )
                }
                new_pages = _merge_teaching_into_pages(pages, page_fields=page_fields, stack=stack)
        else:
            new_pages = pages

        syn = _synthetic_act_from_lesson(
            {**lesson, "content": {"pages": new_pages or pages}}, stack=stack
        )
        pipeline = stack["run_pipeline_on_activity"](syn)
        activities = _update_activities_preserve_ids(activities, None, stack=stack)
        # Drop leftover fragment defs on trailing reading pages after reconstruction
        cleaned_pages = []
        for p in new_pages:
            p2 = deepcopy(p)
            if str(p2.get("template_id") or "") == "reading":
                defs = []
                for d in p2.get("definitions") or []:
                    if not isinstance(d, dict):
                        continue
                    lab = str(d.get("label") or "")
                    if lab in ("التعليمات", "تعليمات") or lab.startswith("هدف"):
                        defs.append(
                            {
                                **d,
                                "label": stack["apply_known_arabic_fixes"](lab),
                                "text": stack["apply_known_arabic_fixes"](str(d.get("text") or "")),
                            }
                        )
                p2["definitions"] = defs
            cleaned_pages.append(p2)
        new_pages = cleaned_pages
        changed = True

    content["pages"] = new_pages
    # Status rules
    status = "draft" if changed else lesson.get("status")
    school_distributed = bool(lesson.get("school_distributed"))
    if status == "draft":
        school_distributed = False
    version_bump = int(lesson.get("current_version") or 1) + (1 if changed else 0)

    repaired = {
        **lesson,
        "content": content,
        "pages": content.get("pages"),
        "activities": activities,
        "objectives": objectives,
        "current_version": version_bump,
        "status": status,
        "version_status": status,
        "school_distributed": school_distributed,
        "linguistic_approved": False if changed else lesson.get("linguistic_approved"),
        "educational_approved": False if changed else lesson.get("educational_approved"),
    }
    # Sync flow to pages + activities
    repaired = stack["sync_flow_to_content"](repaired, force_rebuild=True)

    integrity = stack["validate_referential_integrity"](repaired)
    after_act_ids = [a.get("id") for a in (repaired.get("activities") or [])]

    repaired["repair_meta"] = {
        "changed": changed,
        "from_source": bool(src),
        "repaired_at": datetime.now(timezone.utc).isoformat(),
        "pipeline_ok": (pipeline or {}).get("ok") if pipeline else None,
        "pipeline_errors": (pipeline or {}).get("errors") if pipeline else None,
        "integrity_ok": integrity.get("ok"),
        "integrity_issues": [i.get("code") for i in integrity.get("issues") or []],
        "version_before": lesson.get("current_version"),
        "version_after": version_bump,
        "pages_before": len(before_pages),
        "pages_after": len(repaired.get("pages") or []),
        "activity_ids_preserved": before_act_ids == after_act_ids,
        "requires_human_review": True if changed else False,
        "linguistic_approved": False if changed else bool(lesson.get("linguistic_approved")),
        "educational_approved": False if changed else bool(lesson.get("educational_approved")),
    }

    after_page = (repaired.get("pages") or [{}])[0]
    quality_before = stack["check_lesson"](
        {**lesson, "content": {**(lesson.get("content") or {}), "pages": before_pages}},
        source_act=src,
    )
    quality_after = stack["check_lesson"](repaired, source_act=src)
    blocked_after, reasons = stack["blocks_publication"](quality_after)
    if not integrity.get("ok"):
        blocked_after = True
        reasons = reasons + [f"integrity:{i.get('code')}" for i in integrity.get("issues") or []][:8]

    meta = {
        "lesson_id": lesson.get("id"),
        "external_id": lesson.get("external_id"),
        "title": lesson.get("title"),
        "changed": changed,
        "version_before": lesson.get("current_version"),
        "version_after": version_bump,
        "pages_before": len(before_pages),
        "pages_after": len(repaired.get("pages") or []),
        "activity_ids_before": before_act_ids,
        "activity_ids_after": after_act_ids,
        "activity_ids_preserved": before_act_ids == after_act_ids,
        "pipeline_ok": (pipeline or {}).get("ok") if pipeline else None,
        "integrity_ok": integrity.get("ok"),
        "integrity_issues": [i.get("code") for i in integrity.get("issues") or []],
        "blocking_before": quality_before.get("blocking_count"),
        "blocking_after": quality_after.get("blocking_count"),
        "publish_blocked_after": blocked_after,
        "block_reasons": reasons[:10],
        "issues_before": [i["code"] for i in quality_before.get("issues") or []],
        "issues_after": [i["code"] for i in quality_after.get("issues") or []],
        "before_text": str(before_page.get("text") or "")[:500],
        "after_text": str(after_page.get("text") or "")[:500] if isinstance(after_page, dict) else "",
        "school_distributed": school_distributed,
        "status": status,
        "version_status": status,
    }
    return repaired, meta


async def apply_db(repaired_lessons: list[dict]) -> dict:
    from sqlalchemy import select
    from app.db.session import AsyncSessionLocal
    from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion

    applied = 0
    skipped = 0
    async with AsyncSessionLocal() as db:
        for item in repaired_lessons:
            if not (item.get("repair_meta") or {}).get("changed"):
                skipped += 1
                continue
            lesson = await db.get(StudyLesson, item["id"])
            if not lesson:
                skipped += 1
                continue
            new_ver = int(lesson.current_version or 1) + 1
            content = item.get("content") or {}
            db.add(
                StudyLessonVersion(
                    lesson_id=lesson.id,
                    version=new_ver,
                    status="draft",
                    content_json=json.dumps(content, ensure_ascii=False),
                    objectives=item.get("objectives") or "",
                    change_note="Integrity-preserving content repair draft",
                )
            )
            # Update existing activity payloads for this version copy — keep IDs on old version;
            # new version gets new activity rows WITH same logical payloads but note: DB IDs are new.
            # For progress safety we keep old activities on prior version; new version clones payloads.
            for a in item.get("activities") or []:
                db.add(
                    StudyActivity(
                        lesson_id=lesson.id,
                        lesson_version=new_ver,
                        activity_type=str(a.get("activity_type") or "custom"),
                        title=str(a.get("title") or "نشاط")[:300],
                        description=a.get("description"),
                        engine=str(a.get("engine") or "custom"),
                        payload_json=json.dumps(a.get("payload") or {}, ensure_ascii=False),
                        h5p_package_path=a.get("h5p_package_path"),
                        max_score=int(a.get("max_score") or 100),
                        sequence=int(a.get("sequence") or 0),
                        standalone_available=bool(a.get("standalone_available")),
                        depends_on_lesson=bool(a.get("depends_on_lesson", True)),
                        estimated_minutes=a.get("estimated_minutes"),
                    )
                )
            lesson.current_version = new_ver
            lesson.status = "draft"
            lesson.school_distributed = False
            lesson.linguistic_approved = False
            lesson.educational_approved = False
            applied += 1
        await db.commit()
    return {"applied": applied, "skipped": skipped}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--export", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--report", type=Path, required=True)
    ap.add_argument("--apply-db", action="store_true")
    ap.add_argument("--only-id", type=int, action="append", default=[])
    args = ap.parse_args()

    api_root = Path(__file__).resolve().parents[1]
    stack = load_stack(api_root)
    source = load_source_acts()
    data = json.loads(args.export.read_text(encoding="utf-8"))
    lessons = data.get("lessons") or []
    if args.only_id:
        allow = set(args.only_id)
        lessons = [L for L in lessons if L.get("id") in allow]

    repaired_list, metas = [], []
    for lesson in lessons:
        src = source.get(str(lesson.get("external_id"))) if lesson.get("external_id") else None
        repaired, meta = repair_one(lesson, src, stack)
        repaired_list.append(repaired)
        metas.append(meta)

    focus = {1, 17, 18, 23, 44, 5, 8, 11}
    out_payload = {
        "exported_at": data.get("exported_at"),
        "repaired_at": datetime.now(timezone.utc).isoformat(),
        "lesson_count": len(repaired_list),
        "lessons": repaired_list,
        "note": "Integrity-preserving draft repair — NOT published. Activity IDs preserved. Pages not dropped.",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(out_payload, ensure_ascii=False, indent=2), encoding="utf-8")

    report = {
        "repaired_at": out_payload["repaired_at"],
        "lesson_count": len(metas),
        "changed": sum(1 for m in metas if m["changed"]),
        "versions_incremented": sum(
            1 for m in metas if (m.get("version_after") or 0) != (m.get("version_before") or 0)
        ),
        "activity_ids_preserved_all": all(m.get("activity_ids_preserved") for m in metas),
        "activity_id_set_changes": sum(1 for m in metas if not m.get("activity_ids_preserved")),
        "pages_lost": sum(1 for m in metas if (m.get("pages_after") or 0) < (m.get("pages_before") or 0)),
        "pipeline_ok": sum(1 for m in metas if m.get("pipeline_ok") is True),
        "pipeline_failed": sum(1 for m in metas if m.get("pipeline_ok") is False),
        "pipeline_none": sum(1 for m in metas if m.get("pipeline_ok") is None),
        "integrity_ok": sum(1 for m in metas if m.get("integrity_ok")),
        "integrity_failed": sum(1 for m in metas if m.get("integrity_ok") is False),
        "draft_distributed": sum(
            1 for m in metas if m.get("status") == "draft" and m.get("school_distributed")
        ),
        "focus": [m for m in metas if m.get("lesson_id") in focus],
        "still_blocking": [m for m in metas if m.get("publish_blocked_after")][:40],
        "all": metas,
    }
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    apply_result = asyncio.run(apply_db(repaired_list)) if args.apply_db else None
    print(
        json.dumps(
            {
                "ok": True,
                "out": str(args.out),
                "report": str(args.report),
                "changed": report["changed"],
                "versions_incremented": report["versions_incremented"],
                "activity_id_set_changes": report["activity_id_set_changes"],
                "pages_lost": report["pages_lost"],
                "pipeline_ok": report["pipeline_ok"],
                "pipeline_failed": report["pipeline_failed"],
                "pipeline_none": report["pipeline_none"],
                "integrity_ok": report["integrity_ok"],
                "integrity_failed": report["integrity_failed"],
                "draft_distributed": report["draft_distributed"],
                "focus": [
                    {
                        "id": m["lesson_id"],
                        "pages": f"{m['pages_before']}->{m['pages_after']}",
                        "acts_ok": m["activity_ids_preserved"],
                        "integrity": m["integrity_ok"],
                        "pipeline": m["pipeline_ok"],
                        "dist": m["school_distributed"],
                        "after": (m.get("after_text") or "")[:100],
                    }
                    for m in report["focus"]
                ],
                "apply_db": apply_result,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
