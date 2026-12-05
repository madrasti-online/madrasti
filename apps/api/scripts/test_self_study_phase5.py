"""Phase 5 — Quran Foundation reused; Self Study questionnaire; product flag gating."""

from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ["SELF_STUDY_QURAN_ENABLED"] = "false"

from app.core.config import get_settings

get_settings.cache_clear()


def ok(name: str, cond: bool, detail: str = "") -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        raise SystemExit(1)


def main() -> None:
    print("=== Self Study Phase 5 tests ===")
    import app.modules  # noqa: F401
    from app.modules.registry import get_registered_modules

    codes = {m.code for m in get_registered_modules()}
    ok("quran module registered", "quran" in codes)
    ok("self_study module registered", "self_study" in codes)

    from app.models import QuranChapter, QuranProgramme, QuranVerse  # noqa: F401

    ok("quran models importable", True)

    from app.modules.self_study import quran_questionnaire as qq
    from app.modules.self_study import access as ss_access

    ok("quran product flag off by default", ss_access.quran_product_enabled() is False)
    ok("questionnaire screens", len(qq.SCREENS) >= 4)
    advice = qq.readiness_advice(
        {
            "can_recognise_letters": "yes",
            "can_read_with_vowels": "no",
            "can_read_quran_independently": "no",
            "has_memorised_before": "yes",
        }
    )
    ok("prep arabic recommended", advice["needs_preparatory_arabic"] is True)
    ok("memorisation unverified noted", advice["unverified_memorisation"] is True)
    ok("independent practice allowed", advice["can_practise_without_teacher"] is True)

    # Ensure we did not create a duplicate player module under self_study
    ss_dir = ROOT / "app" / "modules" / "self_study"
    ok("no duplicate quran player in self_study", not (ss_dir / "player.py").exists())
    ok("foundation player present", (ROOT / "app" / "modules" / "quran" / "player.py").is_file())

    print("=== Phase 5 ALL PASS ===")


if __name__ == "__main__":
    main()
