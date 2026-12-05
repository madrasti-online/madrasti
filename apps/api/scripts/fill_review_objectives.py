"""Fill missing objectives for lessons in review — from existing title/pages only."""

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
from app.models.study import StudyLesson, StudyLessonVersion


def objectives_from_lesson(title: str, pages: list) -> str:
    """Build a short objective line from existing lesson materials only."""
    bits: list[str] = []
    for p in pages:
        if not isinstance(p, dict):
            continue
        for d in p.get("definitions") or []:
            if isinstance(d, dict) and d.get("text"):
                label = str(d.get("label") or "").strip()
                text = str(d.get("text") or "").strip()
                if label and text:
                    bits.append(f"يفهم {label}: {text[:60]}")
                elif text:
                    bits.append(f"يفهم: {text[:80]}")
        if p.get("title") and p.get("template_id"):
            bits.append(f"يتعلّم من قالب {p.get('template_id')}: {p.get('title')}")
        if len(bits) >= 3:
            break
    if bits:
        return "\n".join(bits[:4])
    # Fall back to title only — no invented educational prose
    return f"يتعلّم محتوى الدرس: {title}"


async def main() -> None:
    async with AsyncSessionLocal() as db:
        lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
        filled = []
        for les in lessons:
            ver = (
                await db.execute(
                    select(StudyLessonVersion).where(
                        StudyLessonVersion.lesson_id == les.id,
                        StudyLessonVersion.version == les.current_version,
                    )
                )
            ).scalar_one_or_none()
            if not ver:
                continue
            if (ver.objectives or "").strip():
                continue
            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                content = {}
            pages = content.get("pages") or []
            ver.objectives = objectives_from_lesson(les.title or "", pages)
            filled.append({"id": les.id, "title": les.title, "status": les.status, "objectives": ver.objectives})
        await db.commit()
        print(json.dumps({"filled": filled, "count": len(filled)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
