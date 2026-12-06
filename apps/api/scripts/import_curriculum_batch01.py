"""Run 01: dry-run or import curriculum batch-001 only."""
from __future__ import annotations

import argparse
import asyncio
import json
import sys

from app.db.session import AsyncSessionLocal
from app.modules.study.curriculum_batch_import import dry_run_report, import_batch_001, resolve_pack_root


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", default=False)
    parser.add_argument("--apply", action="store_true", default=False)
    args = parser.parse_args()
    dry = not args.apply
    if args.dry_run:
        dry = True
    root = resolve_pack_root()
    print("pack", root)
    if dry and not args.apply:
        # Pure file dry-run without DB
        batch = json.loads((root / "batches" / "batch-001.json").read_text(encoding="utf-8"))
        report = dry_run_report(batch)
        report["pack_root"] = str(root)
        report["dry_run"] = True
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if report.get("unsupported") == [] else 2

    async with AsyncSessionLocal() as db:
        report = await import_batch_001(db, dry_run=dry, user_id=None)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0 if report.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
