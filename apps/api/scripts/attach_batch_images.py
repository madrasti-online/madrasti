"""Attach Cursor-generated batch illustrations to MAD-AR draft lessons.

No Recraft. Copies files into uploads/study/images/batch-NNN/ and wires:
- content.images[]
- lesson.cover_url (first image)
- page.image for teaching page(s)
- story scenes → ordered pages with images
- vocabulary cards → flashcard activity mediaUrl
- writing prompts → question image_url by target_question_id
"""

from __future__ import annotations

import argparse
import asyncio
import json
import shutil
import uuid
from collections import defaultdict
from pathlib import Path
from typing import Any

from sqlalchemy import select

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.curriculum_batch_import import load_image_queue, resolve_pack_root
from app.modules.study.lesson_flow import build_default_flow

BATCH_NUM = 2

_STYLE_PREFIXES = (
    "رسم كرتوني ثنائي الأبعاد بألوان زاهية للأطفال: ",
    "رسم كرتوني ثنائي الأبعاد بألوان زاهية للأطفال:",
)
_STYLE_SUFFIXES = (
    "؛ خلفية بسيطة، بلا أي نص أو حروف أو أرقام في الصورة.",
    "؛ خلفية بسيطة، بلا أي نص أو حروف أو أرقام في الصورة",
    "، بلا أي نص أو حروف أو أرقام في الصورة.",
)


def _student_caption(brief: str | None) -> str:
    """Strip image-design prompt wrappers — never show generation briefs to students."""
    b = (brief or "").strip()
    for p in _STYLE_PREFIXES:
        if b.startswith(p):
            b = b[len(p) :].strip()
            break
    for s in _STYLE_SUFFIXES:
        if s in b:
            b = b.split(s, 1)[0].strip()
    return b.strip(" ؛،")


def _vocab_term_from_brief(brief: str | None, fallback: str) -> str:
    c = _student_caption(brief)
    if c.startswith("بطاقة مفردة:"):
        c = c[len("بطاقة مفردة:") :].strip()
    c = c.split("؛", 1)[0].split("،", 1)[0].strip()
    return c or fallback


def _upload_dir(batch_num: int) -> Path:
    return Path(__file__).resolve().parents[1] / "uploads" / "study" / "images" / f"batch-{batch_num:03d}"


def _public_url(fname: str, batch_num: int) -> str:
    base = (settings.api_public_url or "").rstrip("/")
    rel = f"/uploads/study/images/batch-{batch_num:03d}/{fname}"
    return f"{base}{rel}" if base else rel


def _stage_files(queue: dict[str, Any], batch_num: int) -> dict[str, str]:
    """Copy generated files into uploads; return job_id -> public_url."""
    upload = _upload_dir(batch_num)
    upload.mkdir(parents=True, exist_ok=True)
    root = resolve_pack_root()
    gen = root / "generated" / f"batch-{batch_num:03d}"
    out: dict[str, str] = {}
    for job in queue.get("jobs") or []:
        jid = str(job.get("id") or "")
        if not jid:
            continue
        src = None
        local = job.get("local_path")
        if local and Path(local).exists():
            src = Path(local)
        else:
            matches = list(gen.glob(f"{jid}.*"))
            if matches:
                src = matches[0]
        if not src or not src.exists():
            continue
        dest = upload / f"{jid}{src.suffix.lower()}"
        shutil.copy2(src, dest)
        out[jid] = _public_url(dest.name, batch_num)
    return out


async def attach(dry_run: bool = False, batch_num: int = BATCH_NUM) -> dict[str, Any]:
    queue = load_image_queue(batch_num)
    urls = _stage_files(queue, batch_num)
    by_act: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for job in queue.get("jobs") or []:
        jid = str(job.get("id") or "")
        if jid not in urls:
            continue
        item = {**job, "public_url": urls[jid]}
        by_act[str(job.get("activity_id"))].append(item)
    for aid in by_act:
        by_act[aid].sort(key=lambda j: int(j.get("display_index") or 0))

    report: dict[str, Any] = {
        "staged": len(urls),
        "activities": {},
        "dry_run": dry_run,
        "provider": "cursor",
    }
    if dry_run:
        report["preview"] = {k: [j["id"] for j in v] for k, v in by_act.items()}
        return report

    async with AsyncSessionLocal() as db:
        for mad_id, jobs in by_act.items():
            lesson = (
                await db.execute(select(StudyLesson).where(StudyLesson.external_id == mad_id))
            ).scalar_one_or_none()
            if not lesson:
                report["activities"][mad_id] = {"ok": False, "error": "lesson_not_found"}
                continue

            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == lesson.id,
                        StudyLessonVersion.version == (lesson.current_version or 1),
                    )
                )
            ).scalar_one_or_none()
            if not ver:
                report["activities"][mad_id] = {"ok": False, "error": "version_not_found"}
                continue

            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                content = {}

            images = [
                {
                    "id": j["id"],
                    "url": j["public_url"],
                    "role": j.get("role"),
                    "source": "cursor_generated",
                    # Keep brief only for studio/admin — not copied into student page text
                    "studio_brief_ar": j.get("brief_ar"),
                    "alt_ar": _student_caption(j.get("brief_ar")),
                }
                for j in jobs
            ]
            content["images"] = images
            lesson.cover_url = jobs[0]["public_url"]

            pages = list(content.get("pages") or [])
            roles = {str(j.get("role")) for j in jobs}

            if "story_scene" in roles:
                # One page per story scene: passage on page 1; short scene caption after.
                # Never put image-generation briefs in student-facing text/note.
                passage = ""
                if pages and isinstance(pages[0], dict):
                    passage = str(pages[0].get("text") or "")
                    # If a previous bad attach overwrote passage with a brief, recover from meta
                    if "رسم كرتوني" in passage or "بلا أي نص" in passage:
                        meta = content.get("library_meta") if isinstance(content.get("library_meta"), dict) else {}
                        passage = str(meta.get("passage_ar") or "")
                new_pages = []
                for j in jobs:
                    idx = int(j.get("display_index") or len(new_pages) + 1)
                    caption = _student_caption(j.get("brief_ar")) or f"المشهد {idx}"
                    pid = f"p{idx}"
                    new_pages.append(
                        {
                            "id": pid,
                            "kind": "visual_teaching",
                            "template_id": "reading",
                            "title": lesson.title,
                            "text": passage if idx == 1 else caption,
                            "sentence": (passage if idx == 1 else caption)[:200],
                            "text_display": "paragraph",
                            "image": j["public_url"],
                            "image_url": j["public_url"],
                            "image_alt": caption,
                            "note": "",
                        }
                    )
                pages = new_pages
            elif "writing_prompt" in roles:
                # Keep teaching page; stamp question activities with image_url
                if pages and isinstance(pages[0], dict):
                    pages[0]["image"] = jobs[0]["public_url"]
                    pages[0]["image_url"] = jobs[0]["public_url"]
                acts = (
                    await db.execute(
                        select(StudyActivity).where(
                            StudyActivity.lesson_id == lesson.id,
                            StudyActivity.lesson_version == (lesson.current_version or 1),
                        )
                    )
                ).scalars().all()
                qmap = {str(j.get("target_question_id")): j for j in jobs if j.get("target_question_id")}
                for act in acts:
                    try:
                        payload = json.loads(act.payload_json or "{}")
                    except json.JSONDecodeError:
                        payload = {}
                    # Match by activity description (stores question id) or payload question id
                    qid = str(act.description or "")
                    job = qmap.get(qid)
                    if not job:
                        for block in payload.get("questions") or payload.get("items") or []:
                            if isinstance(block, dict) and str(block.get("id")) in qmap:
                                job = qmap[str(block.get("id"))]
                                break
                    if not job:
                        continue
                    payload["image"] = job["public_url"]
                    payload["image_url"] = job["public_url"]
                    for block in payload.get("questions") or []:
                        if isinstance(block, dict):
                            block["image"] = job["public_url"]
                            block["image_url"] = job["public_url"]
                    for block in payload.get("items") or []:
                        if isinstance(block, dict):
                            block["image"] = job["public_url"]
                            block["image_url"] = job["public_url"]
                    act.payload_json = json.dumps(payload, ensure_ascii=False)
            elif "vocabulary_card" in roles:
                if pages and isinstance(pages[0], dict):
                    pages[0]["image"] = jobs[0]["public_url"]
                    pages[0]["image_url"] = jobs[0]["public_url"]
                cards = [
                    {
                        "id": j["id"],
                        "term": j.get("card_label_ar")
                        or _vocab_term_from_brief(j.get("brief_ar"), str(j["id"])),
                        "definition": "",
                        "image": j["public_url"],
                        "mediaUrl": j["public_url"],
                    }
                    for j in jobs
                ]
                # Upsert a flashcard activity at sequence 0
                existing_fc = (
                    await db.execute(
                        select(StudyActivity).where(
                            StudyActivity.lesson_id == lesson.id,
                            StudyActivity.lesson_version == (lesson.current_version or 1),
                            StudyActivity.activity_type == "flashcard",
                        )
                    )
                ).scalar_one_or_none()
                payload = {
                    "cards": cards,
                    "exchange_kind": "flashcard",
                    "source": f"batch{batch_num:02d}_cursor_images",
                }
                if existing_fc:
                    existing_fc.payload_json = json.dumps(payload, ensure_ascii=False)
                    existing_fc.title = "بطاقات المفردات"
                else:
                    db.add(
                        StudyActivity(
                            lesson_id=lesson.id,
                            lesson_version=lesson.current_version or 1,
                            activity_type="flashcard",
                            title="بطاقات المفردات",
                            description=f"batch{batch_num:02d}-vocab-cards",
                            engine="custom",
                            payload_json=json.dumps(payload, ensure_ascii=False),
                            max_score=100,
                            sequence=0,
                            standalone_available=True,
                            depends_on_lesson=True,
                            estimated_minutes=2,
                        )
                    )
            else:
                # Generic illustrations: stamp teaching page + keep gallery
                if pages and isinstance(pages[0], dict):
                    pages[0]["image"] = jobs[0]["public_url"]
                    pages[0]["image_url"] = jobs[0]["public_url"]
                # Extra pages for additional illustrations
                for j in jobs[1:]:
                    caption = _student_caption(j.get("brief_ar"))
                    pages.append(
                        {
                            "id": f"img-{j['id']}",
                            "kind": "visual_teaching",
                            "template_id": "vocabulary",
                            "title": lesson.title,
                            "text": "",
                            "image": j["public_url"],
                            "image_url": j["public_url"],
                            "image_alt": caption,
                            "note": "",
                        }
                    )

            content["pages"] = pages
            acts = (
                await db.execute(
                    select(StudyActivity).where(
                        StudyActivity.lesson_id == lesson.id,
                        StudyActivity.lesson_version == (lesson.current_version or 1),
                    ).order_by(StudyActivity.sequence)
                )
            ).scalars().all()
            act_dicts = [
                {
                    "id": a.id,
                    "title": a.title,
                    "activity_type": a.activity_type,
                    "sequence": a.sequence,
                }
                for a in acts
            ]
            content["flow"] = build_default_flow(
                pages=pages,
                activities=act_dicts,
                has_cover=True,
            )
            meta = content.get("library_meta") if isinstance(content.get("library_meta"), dict) else {}
            meta["image_jobs_attached"] = [j["id"] for j in jobs]
            meta["image_provider"] = "cursor"
            content["library_meta"] = meta
            ver.content_json = json.dumps(content, ensure_ascii=False)
            if lesson.library_meta_json:
                try:
                    lm = json.loads(lesson.library_meta_json)
                except json.JSONDecodeError:
                    lm = {}
            else:
                lm = {}
            lm["image_jobs_attached"] = [j["id"] for j in jobs]
            lm["image_provider"] = "cursor"
            lesson.library_meta_json = json.dumps(lm, ensure_ascii=False)

            report["activities"][mad_id] = {
                "ok": True,
                "lesson_id": lesson.id,
                "images": len(jobs),
                "cover_url": lesson.cover_url,
            }

        await db.commit()
    report["ok"] = True
    report["uuid"] = uuid.uuid4().hex[:8]
    return report


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", type=int, default=BATCH_NUM)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    dry = args.dry_run or not args.apply
    report = await attach(dry_run=dry, batch_num=args.batch)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("ok") or dry else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
