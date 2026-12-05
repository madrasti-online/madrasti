"""D8: backup + migrate confirmed test Skills Map approvals → fixture."""
from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models import User
from app.models.self_study_curriculum import SelfStudySkillMapEntry


def _test_like(email: str) -> bool:
    e = email or ""
    return e.endswith("@test.local") or "ss-admin-" in e or "ss-cur-" in e


async def main() -> None:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = (
        Path(__file__).resolve().parents[3]
        / "content"
        / "exports"
        / f"ss_skill_map_d8_backup_{stamp}.json"
    )
    async with AsyncSessionLocal() as db:
        rows = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()
        migrate = []
        items = []
        for r in rows:
            u = await db.get(User, r.approved_by_user_id) if r.approved_by_user_id else None
            email = (u.email if u else "") or ""
            if not _test_like(email):
                continue
            migrate.append(r)
            items.append(
                {
                    "id": r.id,
                    "lesson_id": r.lesson_id,
                    "skill_id": r.skill_id,
                    "approval_status": r.approval_status,
                    "approved_by_user_id": r.approved_by_user_id,
                    "approver_email": email,
                    "approved_at": r.approved_at.isoformat() if r.approved_at else None,
                }
            )
        backup_path.parent.mkdir(parents=True, exist_ok=True)
        backup_path.write_text(
            json.dumps(
                {
                    "migrated_at": stamp,
                    "actor": "scripts/_d8_migrate_test_approvals.py",
                    "target_status": "fixture",
                    "items": items,
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        for r in migrate:
            r.approval_status = "fixture"
        await db.commit()
        print(json.dumps({"backed_up": str(backup_path), "migrated": len(migrate)}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
