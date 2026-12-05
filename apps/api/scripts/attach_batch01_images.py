"""Attach Cursor-generated batch-001 illustrations to MAD-AR draft lessons.

No Recraft. Copies files into uploads/study/images/batch-001/ and wires:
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

_UPLOAD = Path(__file__).resolve().parents[1] / "uploads" / "study" / "images" / "batch-001"


def _public_url(fname: str) -> str:
    base = (settings.api_public_url or "").rstrip("/")
    rel = f"/uploads/study/images/batch-001/{fname}"
    return f"{base}{rel}" if base else rel


def _stage_files(queue: dict[str, Any]) -> dict[str, str]:
    """Copy generated files into uploads; return job_id -> public_url."""
    _UPLOAD.mkdir(parents=True, exist_ok=True)
    root = resolve_pack_root()
    gen = root / "generated" / "batch-001"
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
        dest = _UPLOAD / f"{jid}{src.suffix.lower()}"
        shutil.copy2(src, dest)
        out[jid] = _public_url(dest.name)
    return out


async def attach(dry_run: bool = False) -> dict[str, Any]:
    queue = load_image_queue()
    urls = _stage_files(queue)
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
                    "prompt": j.get("brief_ar"),
                    "role": j.get("role"),
                    "source": "cursor_generated",
                }
                for j in jobs
            ]
            content["images"] = images
            lesson.cover_url = jobs[0]["public_url"]

            pages = list(content.get("pages") or [])
            roles = {str(j.get("role")) for j in jobs}

            if "story_scene" in roles:
                # One page per story scene; keep passage on first page
                passage = ""
                if pages and isinstance(pages[0], dict):
                    passage = str(pages[0].get("text") or "")
                new_pages = []
                for j in jobs:
                    pid = f"p{j.get('display_index') or len(new_pages)+1}"
                    new_pages.append(
                        {
                            "id": pid,
                            "kind": "visual_teaching",
                            "template_id": "reading",
                            "title": lesson.title,
                            "text": passage if j.get("display_index") == 1 else str(j.get("brief_ar") or ""),
                            "image": j["public_url"],
                            "image_url": j["public_url"],
                            "note": j.get("brief_ar") or "",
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
                        "term": j.get("card_label_ar") or j.get("brief_ar") or j["id"],
                        "definition": j.get("brief_ar") or "",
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
                    "source": "batch01_cursor_images",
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
                            description="batch01-vocab-cards",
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
                    pages.append(
                        {
                            "id": f"img-{j['id']}",
                            "kind": "visual_teaching",
                            "template_id": "vocabulary",
                            "title": lesson.title,
                            "text": j.get("brief_ar") or "",
                            "image": j["public_url"],
                            "image_url": j["public_url"],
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
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    dry = args.dry_run or not args.apply
    report = await attach(dry_run=dry)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("ok") or dry else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
