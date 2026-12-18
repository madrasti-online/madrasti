"""Create a brand-new Madrasti worksheet from content only (never paste the source PDF)."""

from __future__ import annotations

import html as _html
from typing import Any

import pymupdf

from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.fonts_util import insert_arabic, insert_english, insert_naskh_html
from app.services.pdf_branding.overlays import stamp_hero_header
from app.services.pdf_branding.trace_dots import draw_dotted_letter


def _esc(s: object) -> str:
    return _html.escape("" if s is None else str(s), quote=True)


def _ar_text(s: object) -> str:
    """Keep Arabic punctuation at the end of the RTL line."""
    t = "" if s is None else str(s).strip()
    if not t:
        return ""
    # RLM after sentence punctuation stops . ؟ ! from jumping to the left.
    for mark in (".", "؟", "!", "،", ":", "؛"):
        t = t.replace(mark, mark + "\u200f")
    return _esc(t)


def _hex(c: str) -> tuple[float, float, float]:
    h = c.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def _muted_rgb(muted: str) -> tuple[float, float, float]:
    return _hex(muted)


def _line_ar(page: pymupdf.Page, box: pymupdf.Rect, text: str, *, ink: str, size: float = 14) -> None:
    insert_arabic(page, box, str(text or ""), fontsize=size, color=ink, weight=700, align="right")


def _line_en(page: pymupdf.Page, box: pymupdf.Rect, text: str, *, muted: str) -> None:
    insert_english(page, box, str(text or ""), fontsize=11, color=_muted_rgb(muted))


def _draw_blank_sheet(page: pymupdf.Page, cfg: BrandingConfig) -> None:
    r = page.rect
    teal = _hex(cfg.brand_primary)
    m = float(cfg.border_margin_pt)
    shape = page.new_shape()
    shape.draw_rect(r)
    shape.finish(color=(1, 1, 1), fill=(1, 1, 1), width=0)
    shape.draw_rect(pymupdf.Rect(r.x0 + m, r.y0 + m, r.x1 - m, r.y1 - m), radius=0.025)
    shape.finish(color=teal, fill=None, width=float(cfg.border_width_pt))
    shape.commit()

    foot_y = r.y1 - float(cfg.frame_content_bottom_pt) + 10
    line = page.new_shape()
    line.draw_line(pymupdf.Point(r.x0 + m + 10, foot_y), pymupdf.Point(r.x1 - m - 10, foot_y))
    line.finish(color=teal, width=0.8)
    line.commit()
    insert_naskh_html(
        page,
        pymupdf.Rect(r.x0 + 40, foot_y + 4, r.x1 - 40, r.y1 - m - 2),
        (
            f'<div dir="rtl" style="text-align:center;font-size:11px;font-weight:700;color:{cfg.brand_primary}">'
            f'{_esc(cfg.brand_name_ar)}'
            f'<span dir="ltr" style="unicode-bidi:isolate"> | {_esc(cfg.site_url)}</span></div>'
        ),
    )


def _card(page: pymupdf.Page, rect: pymupdf.Rect, fill: str, border: str | None = None) -> None:
    shape = page.new_shape()
    shape.draw_rect(rect, radius=0.08)
    shape.finish(color=_hex(border) if border else _hex(fill), fill=_hex(fill), width=1.2 if border else 0)
    shape.commit()


def rebuild_worksheet_pdf(
    cfg: BrandingConfig,
    content: dict[str, Any],
) -> pymupdf.Document:
    out = pymupdf.open()
    out.new_page(width=595, height=842)
    page = out[0]
    _draw_blank_sheet(page, cfg)

    title_ar = str(content.get("title_ar") or "")
    title_en = str(content.get("title_en") or "")
    subject_ar = str(content.get("subject_ar") or cfg.worksheet_badge_ar)
    subject_en = str(content.get("subject_en") or cfg.worksheet_badge_en)
    stamp_hero_header(
        page,
        cfg,
        title_ar=title_ar,
        title_en=title_en,
        subject=subject_ar,
        subject_en=subject_en,
    )

    r = page.rect
    m = float(cfg.frame_content_side_pt)
    y = float(cfg.hero_top_pt) + float(cfg.hero_height_pt) + 12
    x0, x1 = r.x0 + m, r.x1 - m
    teal, orange, soft, ink, muted = cfg.brand_primary, cfg.brand_orange, cfg.brand_soft, cfg.ink, cfg.muted
    letters = list(content.get("letters") or [])
    notes = content.get("letter_notes") or []
    steps = list(content.get("steps") or [])
    extra = steps[1:] if len(steps) > 1 else steps

    # Intro
    intro = pymupdf.Rect(x0, y, x1, y + 52)
    _card(page, intro, soft)
    _line_ar(
        page,
        pymupdf.Rect(intro.x0 + 12, intro.y0 + 6, intro.x1 - 12, intro.y0 + 28),
        str(content.get("intro_ar") or ""),
        ink=ink,
    )
    _line_en(
        page,
        pymupdf.Rect(intro.x0 + 12, intro.y0 + 28, intro.x1 - 12, intro.y1 - 2),
        str(content.get("intro_en") or ""),
        muted=muted,
    )
    y = intro.y1 + 10

    # Letter cards — first letter on the RIGHT
    if letters:
        gap = 10
        n = len(letters)
        card_w = (x1 - x0 - gap * (n - 1)) / n
        card_h = 104
        for i, ch in enumerate(letters):
            right = x1 - i * (card_w + gap)
            box = pymupdf.Rect(right - card_w, y, right, y + card_h)
            _card(page, box, "#ffffff", teal)
            note = notes[i] if i < len(notes) else {}
            insert_arabic(
                page,
                pymupdf.Rect(box.x0 + 6, box.y0 + 6, box.x1 - 6, box.y0 + 56),
                ch,
                fontsize=34,
                color=teal,
                weight=700,
                align="center",
            )
            insert_arabic(
                page,
                pymupdf.Rect(box.x0 + 8, box.y0 + 56, box.x1 - 8, box.y0 + 78),
                str(note.get("ar") or ch),
                fontsize=11,
                color=ink,
                weight=600,
                align="center",
            )
            insert_english(
                page,
                pymupdf.Rect(box.x0 + 8, box.y0 + 78, box.x1 - 8, box.y1 - 6),
                str(note.get("en") or ""),
                fontsize=10,
                color=_muted_rgb(muted),
                align=pymupdf.TEXT_ALIGN_CENTER,
            )
        y += card_h + 10

    # Trace with dotted letters
    trace_h = 138
    trace = pymupdf.Rect(x0, y, x1, y + trace_h)
    _card(page, trace, soft)
    step0 = extra[0] if extra else {"ar": "تتبّع كل حرف على السطر.", "en": "Trace each letter on the line."}
    _line_ar(
        page,
        pymupdf.Rect(trace.x0 + 12, trace.y0 + 6, trace.x1 - 12, trace.y0 + 26),
        str(step0.get("ar") or ""),
        ink=ink,
        size=13,
    )
    _line_en(
        page,
        pymupdf.Rect(trace.x0 + 12, trace.y0 + 26, trace.x1 - 12, trace.y0 + 46),
        str(step0.get("en") or ""),
        muted=muted,
    )
    if letters:
        _dotted_row(page, trace, letters, y=trace.y0 + 78, highlight=_hex(orange), faint=(0.55, 0.68, 0.72), size=30)
        _dotted_row(
            page,
            trace,
            list(reversed(letters)),
            y=trace.y0 + 116,
            highlight=(0.55, 0.68, 0.72),
            faint=(0.55, 0.68, 0.72),
            size=30,
        )
    y = trace.y1 + 10

    # Write sections: dotted sample + lines
    for step in extra[1:3]:
        box_h = 118
        box = pymupdf.Rect(x0, y, x1, y + box_h)
        _card(page, box, soft)
        _line_ar(
            page,
            pymupdf.Rect(box.x0 + 12, box.y0 + 6, box.x1 - 12, box.y0 + 26),
            str(step.get("ar") or ""),
            ink=ink,
            size=13,
        )
        _line_en(
            page,
            pymupdf.Rect(box.x0 + 12, box.y0 + 26, box.x1 - 12, box.y0 + 46),
            str(step.get("en") or ""),
            muted=muted,
        )
        if letters:
            _dotted_row(
                page,
                box,
                letters,
                y=box.y0 + 68,
                highlight=(0.55, 0.68, 0.72),
                faint=(0.55, 0.68, 0.72),
                size=26,
            )
        _write_lines(page, box, _hex(teal), top=box.y0 + 90, count=2)
        y = box.y1 + 10

    # Think
    think = pymupdf.Rect(x0, y, x1, min(y + 96, r.y1 - float(cfg.frame_content_bottom_pt) - 4))
    _card(page, think, "#fff8ee", orange)
    _line_ar(
        page,
        pymupdf.Rect(think.x0 + 12, think.y0 + 8, think.x1 - 12, think.y0 + 30),
        str(content.get("think_ar") or ""),
        ink=ink,
        size=13,
    )
    _line_en(
        page,
        pymupdf.Rect(think.x0 + 12, think.y0 + 32, think.x1 - 12, think.y0 + 54),
        str(content.get("think_en") or ""),
        muted=muted,
    )
    _write_lines(page, think, _hex(teal), top=think.y1 - 14, count=1)
    return out


def _dotted_row(
    page: pymupdf.Page,
    box: pymupdf.Rect,
    letters: list[str],
    *,
    y: float,
    highlight: tuple[float, float, float],
    faint: tuple[float, float, float],
    size: float = 26,
) -> None:
    seq = (letters * 8)[:8]
    if not seq:
        return
    span = box.width - 28
    step = span / max(len(seq), 1)
    # RTL: first letter on the right
    for i, ch in enumerate(seq):
        cx = box.x1 - 18 - step * i - step / 2
        color = highlight if i == 0 else faint
        draw_dotted_letter(page, cx, y, ch, size=size, color=color)


def _write_lines(page: pymupdf.Page, box: pymupdf.Rect, color: tuple[float, float, float], *, top: float, count: int) -> None:
    shape = page.new_shape()
    for i in range(count):
        yy = top + i * 14
        shape.draw_line(pymupdf.Point(box.x0 + 16, yy), pymupdf.Point(box.x1 - 16, yy))
        shape.finish(color=color, width=1.0)
    shape.commit()
