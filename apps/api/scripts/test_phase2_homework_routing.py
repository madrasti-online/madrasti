"""Phase 2 static checks: hub School homework is not Quran; mobile has no demo submit."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]


def main() -> None:
    dash = (ROOT / "apps/hub/src/routes/dashboard.$page.tsx").read_text(encoding="utf-8")
    assert 'page === "homework"' in dash
    # Must navigate to interactive homework, not StudentQuran homework tab
    block_start = dash.index('if (page === "homework")')
    block = dash[block_start : block_start + 220]
    assert "Navigate" in block and "/study/homework" in block, block
    assert "StudentQuran" not in block, block

    menus = (ROOT / "apps/hub/src/data/dashboards.ts").read_text(encoding="utf-8")
    assert 'id: "homework"' in menus or '"homework"' in menus
    assert "Interactive homework from your school" in menus

    panel = (ROOT / "apps/mobile/src/components/StudentHomeworkPanel.tsx").read_text(encoding="utf-8")
    for banned in (
        "demo-lesson",
        "Demo lesson completed",
        "Solve demo",
        "setDemoFor",
        "DemoLessonSolve",
        "Arabic · My family",
        "Surah Al-Mulk",
    ):
        assert banned not in panel, f"still contains {banned!r}"

    print("PASS: phase 2 homework routing + no mobile demo submit")


if __name__ == "__main__":
    main()
