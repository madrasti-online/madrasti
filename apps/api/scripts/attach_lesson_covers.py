"""Attach generated lesson cover PNGs to MAD-AR lessons (cover_url only).

Does NOT rewrite pages, activities, or educational text.
Only sets study_lessons.cover_url when currently empty (unless --force).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import shutil
from pathlib import Path
from typing import Any

from sqlalchemy import select

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.study import StudyLesson

UPLOAD_SUBDIR = "covers-v1"


def _upload_dir() -> Path:
    return Path(__file__).resolve().parents[1] / "uploads" / "study" / "images" / UPLOAD_SUBDIR


def _public_url(fname: str) -> str:
    base = (settings.api_public_url or "").rstrip("/")
    rel = f"/uploads/study/images/{UPLOAD_SUBDIR}/{fname}"
    return f"{base}{rel}" if base else rel


async def attach(src_dir: Path, *, dry_run: bool = False, force: bool = False) -> dict[str, Any]:
    files = sorted(src_dir.glob("MAD-AR-*-cover.*"))
    by_ext: dict[str, Path] = {}
    for f in files:
        # MAD-AR-0003-cover.png -> MAD-AR-0003
        stem = f.stem  # MAD-AR-0003-cover
        if not stem.endswith("-cover"):
            continue
        eid = stem[: -len("-cover")]
        by_ext[eid] = f

    upload = _upload_dir()
    if not dry_run:
        upload.mkdir(parents=True, exist_ok=True)

    report: dict[str, Any] = {
        "src": str(src_dir),
        "found_files": len(by_ext),
        "attached": [],
        "skipped": [],
        "missing_lesson": [],
        "dry_run": dry_run,
        "force": force,
    }

    async with AsyncSessionLocal() as db:
        for eid, src in sorted(by_ext.items()):
            res = await db.execute(select(StudyLesson).where(StudyLesson.external_id == eid))
            lesson = res.scalar_one_or_none()
            if not lesson:
                report["missing_lesson"].append(eid)
                continue
            if lesson.cover_url and str(lesson.cover_url).strip() and not force:
                report["skipped"].append({"external_id": eid, "reason": "already_has_cover"})
                continue
            dest_name = f"{eid}-cover{src.suffix.lower()}"
            url = _public_url(dest_name)
            if not dry_run:
                shutil.copy2(src, upload / dest_name)
                lesson.cover_url = url
            report["attached"].append({"external_id": eid, "url": url, "title": lesson.title})
        if not dry_run:
            await db.commit()

    report["attached_count"] = len(report["attached"])
    report["skipped_count"] = len(report["skipped"])
    return report


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="Directory with MAD-AR-XXXX-cover.png files")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true", help="Overwrite existing cover_url")
    ap.add_argument("--report", default="", help="Optional JSON report path")
    args = ap.parse_args()
    src = Path(args.src)
    if not src.is_dir():
        raise SystemExit(f"src not a directory: {src}")
    report = await attach(src, dry_run=args.dry_run, force=args.force)
    text = json.dumps(report, ensure_ascii=False, indent=2)
    print(text)
    if args.report:
        Path(args.report).write_text(text, encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
