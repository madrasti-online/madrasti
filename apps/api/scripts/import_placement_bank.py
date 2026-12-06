"""CLI: dry-run or import Arabic placement bank into DB.

  python scripts/import_placement_bank.py --dry-run
  python scripts/import_placement_bank.py --apply
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", default=False)
    parser.add_argument("--apply", action="store_true", default=False)
    parser.add_argument("--path", type=str, default=None)
    args = parser.parse_args()
    dry_run = not args.apply

    from app.db.base import Base
    from app.db.session import AsyncSessionLocal, engine
    import app.models  # noqa: F401
    from app.db.migrate_lite import ensure_invite_columns
    from app.modules.self_study.placement_bank_import import import_placement_bank

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_invite_columns(conn)

    async with AsyncSessionLocal() as db:
        result = await import_placement_bank(
            db, path=Path(args.path) if args.path else None, dry_run=dry_run
        )
        if result.get("ok") and not dry_run:
            await db.commit()
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if not result.get("ok"):
            raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
