"""Move historical ops tutor documents off /uploads. Dry run by default; --apply during rollout.

Only the old ops-generated uploads/tutors/<id>/doc-<hex>.<ext> namespace is owned by this
migration. Avatars, externally hosted links and the separate tutor-application flow are untouched.
"""
import argparse
import asyncio
import filecmp
import json
import re
import shutil
import sys
from pathlib import Path
from urllib.parse import urlsplit
from uuid import NAMESPACE_URL, uuid5

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models import TutorProfile
from app.modules import ops
from app.modules.ops import account_documents


async def migrate(db, *, apply=False):
    root = ops._UPLOAD_ROOT / "tutors"
    moved = linked = 0
    for folder in sorted(root.glob("*")):
        if not folder.name.isdecimal() or not folder.is_dir() or folder.is_symlink():
            continue
        files = [p for p in folder.iterdir() if p.is_file() and not p.is_symlink()
                 and re.fullmatch(r"doc-[a-f0-9]{12}\.[a-z0-9]+", p.name)]
        if not files:
            continue
        tid = int(folder.name)
        query = select(TutorProfile).where(TutorProfile.id == tid)
        tp = (await db.scalars(query.with_for_update() if apply else query)).one_or_none()
        entries = json.loads(tp.cert_docs_json or "[]") if tp else []
        if not isinstance(entries, list):
            raise ValueError(f"Unrecognized certificate list for tutor {tid}")
        targets = {}
        for src in files:
            public = f"/uploads/tutors/{tid}/{src.name}"
            key = uuid5(NAMESPACE_URL, f"madrasti-ops:{public}").hex
            dest = account_documents.ROOT / "tutors" / str(tid) / key
            targets[public] = f"/api/v1/modules/ops/tutor/documents/{tid}/{key}"
            if apply:
                # Stage a complete copy before changing a DB link or removing any public file.
                dest.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
                if not dest.exists():
                    staging = dest.with_suffix(".partial")
                    shutil.copyfile(src, staging)
                    staging.replace(dest)
                if not filecmp.cmp(src, dest, shallow=False):
                    raise ValueError(f"Private copy does not match for tutor {tid}; original retained")
        for index, entry in enumerate(entries):
            raw = entry.get("url") if isinstance(entry, dict) else entry
            if not isinstance(raw, str):
                continue
            # Only same-site generated links or relative /uploads paths. Never substitute external URLs.
            url = urlsplit(raw)
            if url.netloc and url.netloc != urlsplit(ops.settings.api_public_url).netloc:
                if url.path in targets:
                    raise ValueError(f"Tutor {tid} has a different URL host for a local file; verify API_PUBLIC_URL")
                continue
            new = targets.get(url.path)
            if new:
                entries[index] = {**entry, "url": new} if isinstance(entry, dict) else new
                linked += 1
        moved += len(files)
        if apply:
            if tp:
                tp.cert_docs_json = json.dumps(entries, ensure_ascii=False)
            await db.commit()
            # Retry-safe even after a crash here: destinations are deterministic, copies checked.
            for src in files:
                src.unlink(missing_ok=True)
    return moved, linked


async def main(apply):
    async with AsyncSessionLocal() as db:
        files, links = await migrate(db, apply=apply)
        print(f"{'Applied' if apply else 'Dry run'}: {files} legacy ops tutor file(s), {links} metadata link(s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    asyncio.run(main(parser.parse_args().apply))
