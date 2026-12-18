"""Playpen Sans Arabic for rebuilt worksheets."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import pymupdf

FONTS_DIR = Path(__file__).resolve().parent / "fonts"

_REGULAR_CANDIDATES = [
    FONTS_DIR / "PlaypenSansArabic-Regular.ttf",
    FONTS_DIR / "NotoNaskhArabic-Regular.ttf",
    Path(r"C:\Windows\Fonts\tahoma.ttf"),
    Path("/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf"),
]

_BOLD_CANDIDATES = [
    FONTS_DIR / "PlaypenSansArabic-Bold.ttf",
    FONTS_DIR / "PlaypenSansArabic-SemiBold.ttf",
    FONTS_DIR / "PlaypenSansArabic-Regular.ttf",
    FONTS_DIR / "NotoNaskhArabic-Bold.ttf",
]


@lru_cache(maxsize=1)
def arabic_regular() -> str | None:
    for p in _REGULAR_CANDIDATES:
        if p.is_file():
            return str(p)
    return None


@lru_cache(maxsize=1)
def arabic_bold() -> str | None:
    for p in _BOLD_CANDIDATES:
        if p.is_file():
            return str(p)
    return arabic_regular()


def _archive_add(arch: Any, file_path: str, virtual_name: str) -> None:
    """Add a font file to a MuPDF Archive (works across pymupdf 1.25–1.28)."""
    data = Path(file_path).read_bytes()
    try:
        arch.add((data, virtual_name))
        return
    except Exception:
        pass
    try:
        arch.add(data, path=virtual_name)
        return
    except TypeError:
        arch.add(file_path)


def naskh_css_and_archive() -> tuple[str, Any | None]:
    """CSS + MuPDF Archive for insert_htmlbox (Playpen Sans Arabic)."""
    reg = arabic_regular()
    bold = arabic_bold() or reg
    if not reg:
        return "*{font-family:Tahoma,sans-serif}", None
    reg_name = Path(reg).name
    bold_name = Path(bold).name if bold else reg_name
    arch = pymupdf.Archive()
    _archive_add(arch, reg, reg_name)
    if bold and bold != reg:
        _archive_add(arch, bold, bold_name)
    css = f"""
@font-face {{ font-family: PlaypenSansArabic; src: url({reg_name}); font-weight: 400; }}
@font-face {{ font-family: PlaypenSansArabic; src: url({bold_name}); font-weight: 700; }}
* {{ font-family: PlaypenSansArabic, Tahoma, sans-serif; }}
"""
    return css, arch


def insert_english(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    text: str,
    *,
    fontsize: float = 11,
    color: tuple[float, float, float] = (0.29, 0.33, 0.39),
    align: int | None = None,
) -> None:
    """English under Arabic, right-aligned, Playpen Latin glyphs."""
    if not (text or "").strip():
        return
    fontfile = arabic_regular()
    kwargs: dict[str, Any] = {
        "fontsize": fontsize,
        "color": color,
        "align": pymupdf.TEXT_ALIGN_RIGHT if align is None else align,
    }
    if fontfile:
        kwargs["fontfile"] = fontfile
        kwargs["fontname"] = "playpen-en"
    # Playpen needs extra leading; grow the box if the first try overflows.
    box = pymupdf.Rect(rect)
    rc = page.insert_textbox(box, text.strip(), **kwargs)
    if rc < 0:
        box.y1 = box.y0 + max(box.height + abs(rc) + 6, fontsize * 2.2)
        page.insert_textbox(box, text.strip(), **kwargs)


def insert_naskh_html(page: pymupdf.Page, rect: pymupdf.Rect, html: str) -> None:
    css, archive = naskh_css_and_archive()
    kwargs: dict[str, Any] = {"css": css, "scale_low": 1}
    if archive is not None:
        kwargs["archive"] = archive
    try:
        page.insert_htmlbox(rect, html, **kwargs)
    except TypeError:
        kwargs.pop("scale_low", None)
        page.insert_htmlbox(rect, html, **kwargs)
    except Exception:
        page.insert_htmlbox(rect, html)
