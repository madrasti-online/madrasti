"""Pilot: generate narration + word timings for lesson 1 «رحلة إلى الحديقة» only.

Reuses approved library audio when available. Does not invent educational text/images.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

API = Path("/www/madrasti/apps/api")
if not API.exists():
    API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
os.chdir(API)

from dotenv import load_dotenv

load_dotenv(API / ".env")

from sqlalchemy import select
from app.db.session import AsyncSessionLocal
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.audio_lab import align_clip_with_deepgram, generate_lab_audio
from app.modules.study.lesson_flow import ensure_flow, parse_content


INSTRUCTION = "اختر صح أو خطأ لكل عبارة بناءً على نص الدرس."


async def gen_and_align(db, *, text: str, title: str, purpose: str, category: str, user_id: int | None = None):
    result = await generate_lab_audio(
        db,
        text_vocalised=text,
        display_text=text,
        tts_input=text,
        title_ar=title,
        category=category,
        purpose=purpose,
        pronunciation_type="story" if purpose == "story" else "reading",
        pronunciation_context="connected",
        user_id=user_id,
        force_new=False,
    )
    clip_data = result["clip"]
    clip_id = int(clip_data["id"])
    from app.models.study import StudyAudioClip

    clip = await db.get(StudyAudioClip, clip_id)
    align = await align_clip_with_deepgram(db, clip, original_text=text)
    # Pilot: approve for stories/reading after successful-or-review alignment so player can reuse
    status = align["alignment"].get("status")
    if status in ("aligned", "review"):
        clip.status = "approved"
        clip.approved_categories_json = json.dumps(["stories", "reading"], ensure_ascii=False)
        clip.reviewer_notes = f"pilot L1 — alignment={status}; human listen still recommended"
        from datetime import datetime, timezone

        clip.approved_at = datetime.now(timezone.utc)
    else:
        clip.status = "review"
        clip.reviewer_notes = f"pilot L1 — alignment failed ({status}); linked for playback without highlighting"
    await db.commit()
    await db.refresh(clip)
    return {
        "reused": result.get("reused"),
        "actual_cost_usd": result.get("actual_cost_usd") or 0,
        "estimate_usd": result.get("estimate_usd") or 0,
        "clip": {
            "id": clip.id,
            "public_url": clip.public_url,
            "status": clip.status,
            "alignment_status": clip.alignment_status,
            "word_timings": json.loads(clip.word_timings_json or "{}").get("words"),
        },
        "alignment": align["alignment"],
    }


async def main():
    async with AsyncSessionLocal() as db:
        les = await db.get(StudyLesson, 1)
        if not les:
            raise SystemExit("lesson 1 missing")
        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == 1,
                    StudyLessonVersion.version == les.current_version,
                )
            )
        ).scalar_one()
        content = parse_content(ver.content_json)
        pages = content.get("pages") or []
        report = {"lesson_id": 1, "version": les.current_version, "pages": [], "costs_usd": 0.0}

        for p in pages:
            if not isinstance(p, dict):
                continue
            text = str(p.get("text") or "").strip()
            if not text:
                continue
            title = f"سرد — {les.title} — صفحة {p.get('id')}"
            # Reuse if page already has linked clip with timings
            if p.get("audio") and p.get("word_timings") and p.get("alignment_status") in ("aligned", "review"):
                report["pages"].append({"id": p.get("id"), "skipped": "already_linked"})
                continue
            out = await gen_and_align(
                db,
                text=text,
                title=title,
                purpose="story",
                category="القصص",
            )
            p["audio"] = out["clip"]["public_url"]
            p["audio_url"] = out["clip"]["public_url"]
            p["audio_clip_id"] = out["clip"]["id"]
            p["word_timings"] = out["clip"]["word_timings"]
            p["alignment_status"] = out["clip"]["alignment_status"]
            report["costs_usd"] += float(out.get("actual_cost_usd") or 0)
            report["pages"].append(
                {
                    "id": p.get("id"),
                    "clip_id": out["clip"]["id"],
                    "url": out["clip"]["public_url"],
                    "alignment": out["clip"]["alignment_status"],
                    "reused": out.get("reused"),
                    "cost_usd": out.get("actual_cost_usd"),
                }
            )

        # Instruction audio for existing TF game — no answers
        instr = await gen_and_align(
            db,
            text=INSTRUCTION,
            title="تعليمات صح أم خطأ — رحلة إلى الحديقة",
            purpose="reading",
            category="القراءة",
        )
        report["costs_usd"] += float(instr.get("actual_cost_usd") or 0)
        report["instruction"] = {
            "clip_id": instr["clip"]["id"],
            "url": instr["clip"]["public_url"],
            "alignment": instr["clip"]["alignment_status"],
            "cost_usd": instr.get("actual_cost_usd"),
        }

        acts = (
            await db.execute(
                select(StudyActivity)
                .where(StudyActivity.lesson_id == 1)
                .order_by(StudyActivity.sequence, StudyActivity.id)
            )
        ).scalars().all()
        tf = next((a for a in acts if a.activity_type == "true_false"), None)
        if tf:
            try:
                payload = json.loads(tf.payload_json or "{}")
            except json.JSONDecodeError:
                payload = {}
            payload["intro"] = payload.get("intro") or INSTRUCTION
            payload["instruction_audio_url"] = instr["clip"]["public_url"]
            # never put answer audio
            tf.payload_json = json.dumps(payload, ensure_ascii=False)
            tf.lesson_version = les.current_version

        # Read/record using existing page-1 passage + its narration
        page1 = next((p for p in pages if isinstance(p, dict) and str(p.get("id")) == "1"), pages[0] if pages else None)
        rr = next((a for a in acts if a.activity_type == "read_record"), None)
        if page1 and not rr:
            rr_payload = {
                "text": page1.get("text"),
                "text_vocalised": page1.get("text"),
                "reference_audio_url": page1.get("audio") or page1.get("audio_url"),
                "image_url": page1.get("image_url") or page1.get("image"),
                "max_attempts": 5,
                "recording_required": True,
                "label": "تطابق الكلمات المقروءة",
                "not_pronunciation_accuracy": True,
            }
            rr = StudyActivity(
                lesson_id=1,
                lesson_version=les.current_version,
                title="اقرأ وسجّل: رحلة إلى الحديقة",
                activity_type="read_record",
                engine="custom",
                payload_json=json.dumps(rr_payload, ensure_ascii=False),
                max_score=100,
                sequence=1,
                description="استمع ثم اقرأ المقطع وسجّل صوتك",
            )
            db.add(rr)
            await db.flush()
            report["read_record_activity_id"] = rr.id
        elif rr and page1:
            try:
                payload = json.loads(rr.payload_json or "{}")
            except json.JSONDecodeError:
                payload = {}
            payload["text_vocalised"] = page1.get("text")
            payload["text"] = page1.get("text")
            payload["reference_audio_url"] = page1.get("audio") or page1.get("audio_url")
            rr.payload_json = json.dumps(payload, ensure_ascii=False)
            rr.lesson_version = les.current_version
            report["read_record_activity_id"] = rr.id

        await db.flush()
        acts2 = (
            await db.execute(
                select(StudyActivity)
                .where(StudyActivity.lesson_id == 1)
                .order_by(StudyActivity.sequence, StudyActivity.id)
            )
        ).scalars().all()
        # Order: pages then read_record then true_false
        for a in acts2:
            if a.activity_type == "read_record":
                a.sequence = 10
            elif a.activity_type == "true_false":
                a.sequence = 20
        act_dicts = [
            {
                "id": a.id,
                "title": a.title,
                "activity_type": a.activity_type,
                "engine": a.engine,
                "sequence": a.sequence,
            }
            for a in acts2
        ]
        content["pages"] = pages
        content["player_mode"] = "sequential"
        content["flow"] = ensure_flow(content, activities=act_dicts, cover_url=les.cover_url)
        ver.content_json = json.dumps(content, ensure_ascii=False)
        ver.change_note = "pilot: page narration + word timings + read_record"
        await db.commit()
        report["preview"] = "https://madrasti.online/study/lesson/1?preview=1"
        print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
