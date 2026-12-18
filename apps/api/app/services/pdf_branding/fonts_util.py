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
    if box.height < fontsize * 2.0:
        box.y1 = box.y0 + fontsize * 2.0
    rc = page.insert_textbox(box, text.strip(), **kwargs)
    if rc < 0:
        box.y1 = min(page.rect.y1 - 8, box.y0 + max(box.height + abs(rc) + 4, fontsize * 2.4))
        page.insert_textbox(box, text.strip(), **kwargs)


def insert_arabic(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    text: str,
    *,
    fontsize: float = 14,
    color: str = "#111111",
    weight: int = 700,
    align: str = "right",
) -> None:
    """Shaped Arabic that starts on the right (htmlbox ignores text-align:right)."""
    import html as _html

    raw = (text or "").strip()
    if not raw:
        return
    # htmlbox ignores flex justify-content, so "center" must use text-align.
    # direction:rtl keeps Arabic shaping. flex-end still places right-aligned labels.
    if align == "center":
        html = (
            f'<div style="width:100%;text-align:center;direction:rtl;'
            f'font-size:{fontsize}px;font-weight:{weight};color:{color};line-height:1.35">'
            f"{_html.escape(raw)}</div>"
        )
    elif align == "left":
        html = (
            f'<div style="display:flex;justify-content:flex-start;direction:ltr;text-align:left;'
            f'font-size:{fontsize}px;font-weight:{weight};color:{color};line-height:1.35">'
            f"{_html.escape(raw)}</div>"
        )
    else:
        html = (
            f'<div style="display:flex;justify-content:flex-end;direction:rtl;'
            f'font-size:{fontsize}px;font-weight:{weight};color:{color};line-height:1.35">'
            f"{_html.escape(raw)}</div>"
        )
    insert_naskh_html(page, rect, html)


def insert_naskh_html(page: pymupdf.Page, rect: pymupdf.Rect, html: str) -> None:
    css, archive = naskh_css_and_archive()
    kwargs: dict[str, Any] = {"css": css, "scale_low": 0}
    if archive is not None:
        kwargs["archive"] = archive
    try:
        spare, _scale = page.insert_htmlbox(rect, html, **kwargs)
        if spare < 0:
            page.insert_htmlbox(rect, html, css=css, archive=archive)
    except TypeError:
        kwargs.pop("scale_low", None)
        page.insert_htmlbox(rect, html, **kwargs)
    except Exception:
        page.insert_htmlbox(rect, html)
