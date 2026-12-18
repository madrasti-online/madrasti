"""Unit tests for worksheet PDF branding helpers (no API key required)."""

from __future__ import annotations

import asyncio
import sys
import tempfile
from pathlib import Path

# Allow running as scripts/test_*.py from apps/api
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import pymupdf  # noqa: E402

from app.services.pdf_branding.config import BrandingConfig  # noqa: E402
from app.services.pdf_branding.deepseek_copy import deterministic_copy, deterministic_worksheet  # noqa: E402
from app.services.pdf_branding.fonts_util import arabic_regular  # noqa: E402
from app.services.pdf_branding.pipeline import process_pdf_file  # noqa: E402
from app.services.pdf_branding.rebuild import rebuild_worksheet_pdf  # noqa: E402
from app.services.pdf_branding.redact import cover_chrome  # noqa: E402
from app.services.pdf_branding.split_name import sanitize_filename, title_from_text, unique_name  # noqa: E402


def test_sanitize_and_unique() -> None:
    assert sanitize_filename("Similar letters: Dāl & Dhāl") == "similar-letters-dal-dhal"
    assert sanitize_filename("الحروف")  # arabic maps to something non-empty
    used: set[str] = set()
    a = unique_name("sheet", used)
    b = unique_name("sheet", used)
    assert a == "sheet.pdf"
    assert b == "sheet-2.pdf"


def test_title_from_text() -> None:
    raw = "WORKSHEET\nالحروف المتشابهة: د، ذ\nSimilar Arabic letters\n"
    t = title_from_text(raw, fallback="x")
    assert "د" in t or "Similar" in t or "الحروف" in t


def test_deterministic_copy_fallback() -> None:
    out = deterministic_copy(
        title_hint="Dal Dhal",
        extracted={"header": "الحروف المتشابهة\nSimilar letters", "footer": "madrasti.online"},
    )
    assert out["footer_en"]
    assert "madrasti" in out["footer_en"].lower() or "Learning" in out["footer_en"]
    assert arabic_regular(), "Playpen Sans Arabic font must be bundled"
    assert "Playpen" in (arabic_regular() or "")
    ws = deterministic_worksheet(title_hint="similar letters dal dhal", letters=["د", "ذ"])
    doc = rebuild_worksheet_pdf(BrandingConfig(), ws)
    assert doc.page_count == 1
    text = doc[0].get_text("text")
    assert "د" in text or "ذ" in text or "حرف" in text or len(text) > 20
    doc.close()


def test_cover_logo_footer_keeps_body() -> None:
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text(pymupdf.Point(40, 40), "OLD LOGO", fontsize=14)
    page.insert_text(pymupdf.Point(72, 400), "BODY CONTENT", fontsize=12)
    page.insert_text(pymupdf.Point(72, 800), "OLD FOOTER", fontsize=10)
    cfg = BrandingConfig(header_height_pt=60, footer_height_pt=40, use_deepseek=False, use_frame_template=False)
    cfg.source_top_crop_pt = 60
    cfg.source_bottom_crop_pt = 40
    captured = cover_chrome(page, cfg)
    assert isinstance(captured, dict)
    mid = page.get_text("text", clip=pymupdf.Rect(50, 350, 300, 450))
    assert "BODY" in mid
    doc.close()


def test_process_split_pages() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        src = tmp_path / "pack.pdf"
        doc = pymupdf.open()
        for i in range(3):
            p = doc.new_page(width=595, height=842)
            p.insert_text(pymupdf.Point(80, 80), f"Worksheet Title {i + 1}", fontsize=16)
            p.insert_text(pymupdf.Point(80, 400), f"Exercise {i + 1}", fontsize=12)
        doc.save(src)
        doc.close()

        out = tmp_path / "out"
        cfg = BrandingConfig(
            split_pages=True,
            use_deepseek=False,
            header_height_pt=60,
            footer_height_pt=40,
            use_frame_template=True,
        )
        results = asyncio.run(process_pdf_file(src, out, cfg))
        assert len(results) == 3
        assert all(Path(r.path).is_file() for r in results)
        names = {r.filename for r in results}
        assert len(names) == 3


def main() -> int:
    test_sanitize_and_unique()
    test_title_from_text()
    test_deterministic_copy_fallback()
    test_cover_logo_footer_keeps_body()
    test_process_split_pages()
    print("OK worksheet branding tests")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
