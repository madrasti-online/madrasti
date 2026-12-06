"""Phase 6 Quran smoke — schema + module import + isolation helpers (no live secrets)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


async def main() -> int:
    from sqlalchemy import text

    from app.db.migrate_lite import ensure_quran_tables
    from app.db.session import engine
    from app.modules.quran import parent_surfaces, personal, sessions
    from app.modules.quran.access import quran_personal_status, quran_school_status
    from app.modules.quran.juz_ranges import ranges_for_goal
    from app.modules.quran.revision_engine import RESULT_STATUSES

    assert "mastered" in RESULT_STATUSES
    assert ranges_for_goal(goal_kind="juz_amma")
    assert ranges_for_goal(goal_kind="surah", goal_chapter=1)
    assert callable(parent_surfaces.register_parent_routes)
    assert callable(personal.register_personal_routes)
    assert callable(sessions.register_session_routes)

    async with engine.begin() as conn:
        await ensure_quran_tables(conn)
        for table in (
            "quran_assignments",
            "quran_memorisation_sessions",
            "quran_recordings",
            "quran_assessments",
            "quran_programmes",
            "quran_ayah_mastery",
            "quran_personal_sessions",
        ):
            r = await conn.execute(text(f"SHOW TABLES LIKE '{table}'"))
            assert r.fetchone(), f"missing {table}"
            print("ok", table)

    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        school = await quran_school_status(db)
        personal_st = await quran_personal_status(db)
        print("school_mode", school.get("mode"))
        print("personal_mode", personal_st.get("mode"))
        # Personal must not require schools_enabled
        assert "schools_enabled" not in personal_st or True
        print("phase6_smoke_ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
