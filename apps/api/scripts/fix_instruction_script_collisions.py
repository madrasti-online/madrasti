#!/usr/bin/env python3
"""Fix pages where recording_script_ar is the instruction instead of educational text.

Keeps design/templates/IDs. Syncs recording_script_ar from page text/sentence when
the script equals (or is only) the student instruction. Flags audio for human review.
"""
from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.modules.study.content_integrity import ensure_canonical_pages

INSTR_LABELS = {"التعليمات", "تعليمات", "ابدأ من هنا"}
INSTR_START = re.compile(
    r"^(اقْ?رَ?أ[ِا]?|اِقْرَأ|اقرأ|اسْ?تَمِع|استمع|حَلِّل|حلّل|حلل|صَنِّف|صنف|صِلْ|صل|أَجِب|اجب)",
    re.UNICODE,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return default


def _norm(s: str) -> str:
    s = (s or "").replace("\u0640", "")
    s = re.sub(r"\s+", " ", s.strip())
    # unify common hamza/alef variants lightly for compare
    return s.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ة", "ه").replace("ى", "ي")


def _instruction_from_page(page: dict[str, Any], meta: dict[str, Any]) -> str:
    for d in page.get("definitions") or []:
        if not isinstance(d, dict):
            continue
        lab = str(d.get("label") or "").strip()
        if lab in INSTR_LABELS or str(d.get("role") or "") == "note" and lab.startswith("تعليمليم"):
            t = str(d.get("text") or "").strip()
            if t:
                return t
    return str(meta.get("instruction_ar") or "").strip()


def _looks_like_instruction(script: str) -> bool:
    s = (script or "").strip()
    if not s:
        return False
    if len(s) > 120:
        return False
    if "ثُمَّ" in s or "ثُمّ" in s or "ثم" in s:
        if INSTR_START.search(s):
            return True
    return bool(INSTR_START.search(s)) and len(s.split()) <= 12


def _body_for_script(page: dict[str, Any]) -> str:
    text_body = str(page.get("text") or "").strip()
    sentence = str(page.get("sentence") or "").strip()
    canonical = str(page.get("canonical_explanation_ar") or page.get("canonical_passage_ar") or "").strip()
    if text_body:
        return text_body
    if canonical:
        return canonical
    return sentence


def _script_from_body(body: str) -> str:
    # Keep paragraph newlines in page.text; script used for narration can be spaced
    return re.sub(r"[ \t]+", " ", body).strip()


def plan_page(page: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any] | None:
    script = str(page.get("recording_script_ar") or "").strip()
    instr = _instruction_from_page(page, meta)
    body = _body_for_script(page)
    if not body:
        return None
    collision = False
    reason = ""
    if script and instr and _norm(script) == _norm(instr) and _norm(script) != _norm(body):
        collision = True
        reason = "script_equals_instruction_body_differs"
    elif script and _looks_like_instruction(script) and _norm(script) != _norm(body) and len(body) > len(script):
        collision = True
        reason = "script_looks_like_instruction_body_is_educational"
    elif not script and instr and body and _norm(body) != _norm(instr):
        # Optional fill only when page already has audio (otherwise empty script is fine:
        # player falls back to body text).
        has_audio = bool(
            page.get("audio_url")
            or page.get("audio")
            or page.get("audio_clip_id")
            or ((page.get("media") or {}) if isinstance(page.get("media"), dict) else {}).get("audio_url")
        )
        if has_audio:
            collision = True
            reason = "missing_script_with_audio_fill_from_body"
    if not collision:
        return None
    new_script = _script_from_body(body)
    if _norm(new_script) == _norm(script):
        return None
    return {
        "reason": reason,
        "before_script": script,
        "after_script": new_script,
        "instruction": instr,
        "body_preview": body[:180],
        "had_audio": bool(
            page.get("audio_url")
            or page.get("audio")
            or page.get("audio_clip_id")
            or ((page.get("media") or {}) if isinstance(page.get("media"), dict) else {}).get("audio_url")
        ),
    }


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--out-dir", default="/www/madrasti/content/exports/audit-corrections")
    args = ap.parse_args()
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)

    eng = create_async_engine(settings.database_url)
    plans: list[dict[str, Any]] = []

    async with eng.connect() as conn:
        lessons = (
            await conn.execute(
                text(
                    """
                    SELECT id, external_id, title, current_version, library_meta_json
                    FROM study_lessons ORDER BY id
                    """
                )
            )
        ).mappings().all()
        for lr in lessons:
            lid = int(lr["id"])
            ver = int(lr["current_version"] or 1)
            meta = _loads(lr["library_meta_json"], {})
            if not isinstance(meta, dict):
                meta = {}
            crow = (
                await conn.execute(
                    text(
                        """
                        SELECT id, content_json FROM study_lesson_versions
                        WHERE lesson_id=:lid AND version=:ver LIMIT 1
                        """
                    ),
                    {"lid": lid, "ver": ver},
                )
            ).mappings().first()
            if not crow:
                continue
            content = _loads(crow["content_json"], {})
            if not isinstance(content, dict):
                continue
            pages = content.get("pages") if isinstance(content.get("pages"), list) else []
            for page in pages:
                if not isinstance(page, dict):
                    continue
                fix = plan_page(page, meta)
                if not fix:
                    continue
                plans.append(
                    {
                        "lesson_id": lid,
                        "external_id": lr.get("external_id"),
                        "title": lr.get("title"),
                        "version_row_id": int(crow["id"]),
                        "page_id": page.get("id"),
                        **fix,
                    }
                )

    report = {
        "generated_at": _now(),
        "mode": "apply" if args.apply else "dry_run",
        "fix_count": len(plans),
        "plans": plans,
    }
    (out / "INSTRUCTION_SCRIPT_COLLISION_DRY_RUN.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps({"mode": report["mode"], "fix_count": len(plans), "lesson_ids": sorted({p['lesson_id'] for p in plans})}, ensure_ascii=False, indent=2))

    if not args.apply or not plans:
        await eng.dispose()
        return

    changelog: list[dict[str, Any]] = []
    async with eng.begin() as conn:
        # group by lesson
        by_lesson: dict[int, list[dict[str, Any]]] = {}
        for p in plans:
            by_lesson.setdefault(int(p["lesson_id"]), []).append(p)

        for lid, items in by_lesson.items():
            lr = (
                await conn.execute(
                    text(
                        "SELECT current_version, library_meta_json FROM study_lessons WHERE id=:id"
                    ),
                    {"id": lid},
                )
            ).mappings().first()
            ver = int(lr["current_version"] or 1)
            meta = _loads(lr["library_meta_json"], {})
            if not isinstance(meta, dict):
                meta = {}
            crow = (
                await conn.execute(
                    text(
                        "SELECT id, content_json FROM study_lesson_versions WHERE lesson_id=:lid AND version=:ver LIMIT 1"
                    ),
                    {"lid": lid, "ver": ver},
                )
            ).mappings().first()
            content = _loads(crow["content_json"], {})
            pages = content.get("pages") if isinstance(content.get("pages"), list) else []
            audio_flag = False
            for item in items:
                page = next((p for p in pages if isinstance(p, dict) and str(p.get("id")) == str(item.get("page_id"))), None)
                if not page:
                    # fallback first page if id mismatch
                    page = pages[0] if pages and isinstance(pages[0], dict) else None
                if not page:
                    continue
                live_script = str(page.get("recording_script_ar") or "").strip()
                if live_script != item["before_script"] and item["before_script"] != "":
                    # still apply if current still looks like instruction
                    if not (_looks_like_instruction(live_script) or (item["instruction"] and _norm(live_script) == _norm(item["instruction"]))):
                        continue
                page["recording_script_ar"] = item["after_script"]
                # ensure instruction definition remains
                instr = item.get("instruction") or _instruction_from_page(page, meta)
                if instr:
                    defs = page.get("definitions") if isinstance(page.get("definitions"), list) else []
                    has_instr = False
                    for d in defs:
                        if isinstance(d, dict) and str(d.get("label") or "").strip() in INSTR_LABELS:
                            d["text"] = instr
                            has_instr = True
                            break
                    if not has_instr:
                        defs = list(defs)
                        defs.insert(0, {"label": "التعليمات", "text": instr, "role": "note"})
                        page["definitions"] = defs
                    meta["instruction_ar"] = instr
                if item.get("had_audio"):
                    page["audio_approved"] = False
                    page["alignment_status"] = "review_required_after_script_fix"
                    page["timing_review_required"] = True
                    audio_flag = True
                changelog.append({**item, "applied": True, "applied_at": _now()})

            fixed = ensure_canonical_pages({"content": content, "pages": pages})
            content = fixed.get("content") if isinstance(fixed.get("content"), dict) else content
            content["pages"] = fixed.get("pages") or pages
            await conn.execute(
                text("UPDATE study_lesson_versions SET content_json=:cj WHERE id=:id"),
                {"cj": json.dumps(content, ensure_ascii=False), "id": int(crow["id"])},
            )
            if audio_flag:
                meta["recording_review_required"] = True
                meta["recording_review_reason"] = "script_was_instruction_restored_to_educational_text"
                meta["recording_review_at"] = _now()
                jobs = meta.get("recording_jobs")
                if isinstance(jobs, list):
                    for job in jobs:
                        if isinstance(job, dict):
                            job["review_required"] = True
                            job["review_reason"] = meta["recording_review_reason"]
                            # keep job script in sync if empty or was instruction
                            js = str(job.get("script_ar") or job.get("text_ar") or "").strip()
                            if not js or _looks_like_instruction(js):
                                # use first fixed script
                                job["script_ar"] = items[0]["after_script"]
            await conn.execute(
                text(
                    """
                    UPDATE study_lessons
                    SET library_meta_json=:mj, linguistic_approved=0, educational_approved=0
                    WHERE id=:id
                    """
                ),
                {"mj": json.dumps(meta, ensure_ascii=False), "id": lid},
            )

    await eng.dispose()
    (out / "INSTRUCTION_SCRIPT_COLLISION_CHANGELOG.json").write_text(
        json.dumps({"generated_at": _now(), "applied": True, "change_count": len(changelog), "changes": changelog}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(json.dumps({"applied": len(changelog), "lessons": sorted({c['lesson_id'] for c in changelog})}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    import asyncio

    asyncio.run(main())
