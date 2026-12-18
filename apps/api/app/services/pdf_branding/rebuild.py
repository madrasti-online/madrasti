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


def _hex(c: str) -> tuple[float, float, float]:
    h = c.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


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
    shape.draw_rect(rect, radius=0.06)
    shape.finish(
        color=_hex(border) if border else _hex(fill),
        fill=_hex(fill),
        width=1.15 if border else 0,
    )
    shape.commit()


def _rule(page: pymupdf.Page, x0: float, x1: float, y: float, color: tuple[float, float, float], width: float = 1.15) -> None:
    shape = page.new_shape()
    shape.draw_line(pymupdf.Point(x0, y), pymupdf.Point(x1, y))
    shape.finish(color=color, width=width)
    shape.commit()


def _dot_rule(
    page: pymupdf.Page,
    x0: float,
    x1: float,
    y: float,
    color: tuple[float, float, float] = (0.62, 0.74, 0.77),
    *,
    radius: float = 0.62,
    step: float = 4.2,
) -> None:
    """Very light dotted writing guide."""
    if x1 <= x0:
        return
    shape = page.new_shape()
    x = x0
    while x <= x1:
        shape.draw_circle(pymupdf.Point(x, y), radius)
        shape.finish(color=color, fill=color, width=0)
        x += step
    shape.commit()


def _write_lines(
    page: pymupdf.Page,
    box: pymupdf.Rect,
    color: tuple[float, float, float],
    *,
    top: float,
    count: int,
    gap: float = 24,
) -> None:
    if count <= 0:
        return
    for i in range(count):
        yy = top + i * gap
        if yy > box.y1 - 8:
            break
        _dot_rule(page, box.x0 + 14, box.x1 - 14, yy)


def _dotted_on_line(
    page: pymupdf.Page,
    x_right: float,
    x_left: float,
    baseline: float,
    letter: str,
    color: tuple[float, float, float],
    *,
    size: float = 26,
) -> None:
    span = max(40.0, x_right - x_left)
    count = 6
    step = span / count
    for i in range(count):
        cx = x_right - step * i - step / 2
        draw_dotted_letter(page, cx, baseline - size * 0.38, letter, size=size, color=color)


def _trace_letters(act: dict[str, Any], letters: list[str]) -> list[str]:
    got = [str(x) for x in (act.get("letters") or letters or []) if str(x).strip()]
    return got[:3]


def _activity_height(act: dict[str, Any], letters: list[str]) -> float:
    kind = str(act.get("type") or "prompt")
    lines = int(act.get("lines") or 0)
    if kind == "meet":
        return 118
    if kind == "trace":
        n = max(1, len(_trace_letters(act, letters)))
        return 50 + n * 68
    if kind in {"write", "prompt", "circle", "match", "read"}:
        return 62 + max(lines, 2) * 26
    if kind == "think":
        return 78
    return 72


def rebuild_worksheet_pdf(
    cfg: BrandingConfig,
    content: dict[str, Any],
) -> pymupdf.Document:
    out = pymupdf.open()
    out.new_page(width=595, height=842)
    page = out[0]
    _draw_blank_sheet(page, cfg)

    stamp_hero_header(
        page,
        cfg,
        title_ar=str(content.get("title_ar") or ""),
        title_en=str(content.get("title_en") or ""),
        subject=str(content.get("subject_ar") or cfg.worksheet_badge_ar),
        subject_en=str(content.get("subject_en") or cfg.worksheet_badge_en),
        letters=[str(ch) for ch in (content.get("letters") or []) if str(ch).strip()],
    )

    r = page.rect
    m = float(cfg.frame_content_side_pt)
    y = float(cfg.hero_top_pt) + float(cfg.hero_height_pt) + 10
    x0, x1 = r.x0 + m, r.x1 - m
    bottom = r.y1 - float(cfg.frame_content_bottom_pt) - 8
    letters = list(content.get("letters") or [])
    notes = list(content.get("letter_notes") or [])
    activities = list(content.get("activities") or [])
    if not activities:
        activities = [
            {
                "type": "prompt",
                "ar": str(content.get("intro_ar") or "اقرأ ثم أجب."),
                "en": str(content.get("intro_en") or "Read, then answer."),
                "lines": 4,
            }
        ]

    intro_ar = str(content.get("intro_ar") or "")
    intro_en = str(content.get("intro_en") or "")
    first_type = str((activities[0] or {}).get("type") or "")
    if (intro_ar or intro_en) and first_type != "meet":
        intro = pymupdf.Rect(x0, y, x1, y + 46)
        _card(page, intro, cfg.brand_soft, cfg.brand_primary)
        insert_arabic(
            page,
            pymupdf.Rect(intro.x0 + 12, intro.y0 + 4, intro.x1 - 12, intro.y0 + 24),
            intro_ar,
            fontsize=13,
            color=cfg.ink,
            weight=700,
            align="right",
        )
        insert_english(
            page,
            pymupdf.Rect(intro.x0 + 12, intro.y0 + 24, intro.x1 - 12, intro.y1 - 3),
            intro_en,
            fontsize=10,
            color=_hex(cfg.muted),
        )
        y = intro.y1 + 8

    gap = 6.0
    heights = [_activity_height(a, letters) for a in activities]
    raw_h = sum(heights) + gap * max(len(activities) - 1, 0)
    avail = bottom - y
    leftover = avail - raw_h
    if leftover > 8:
        grow_idx = [i for i, a in enumerate(activities) if str(a.get("type") or "") in {"write", "think", "prompt", "trace"}]
        if grow_idx:
            extra = leftover / len(grow_idx)
            for i in grow_idx:
                heights[i] += extra
    elif raw_h > avail and raw_h > 0:
        scale = avail / raw_h
        heights = [max(70.0 if str(a.get("type")) in {"write", "think", "trace"} else 56.0, h * scale) for a, h in zip(activities, heights)]
        overflow = sum(heights) + gap * max(len(activities) - 1, 0) - avail
        if overflow > 0:
            heights[-1] = max(64.0, heights[-1] - overflow)

    for act, h in zip(activities, heights):
        if y + 48 > bottom:
            break
        h = min(h, bottom - y)
        box = pymupdf.Rect(x0, y, x1, y + h)
        _draw_activity(page, box, act, letters, notes, cfg)
        y = box.y1 + gap
    return out


def _step_icon(page: pymupdf.Page, box: pymupdf.Rect, kind: str, cfg: BrandingConfig) -> float:
    """Small activity icon on the right — no step numbers."""
    if kind == "meet":
        return box.x1 - 12
    cx = box.x1 - 18
    cy = box.y0 + 18
    color = _hex(cfg.brand_orange if kind == "think" else cfg.brand_primary)
    shape = page.new_shape()
    if kind == "trace":
        _draw_pencil(shape, cx, cy, color)
    elif kind == "think":
        _draw_bulb(shape, cx, cy, color)
    elif kind in {"write", "prompt", "read"}:
        _draw_pencil(shape, cx, cy, color)
        shape.draw_line(pymupdf.Point(cx - 7, cy + 8), pymupdf.Point(cx + 6, cy + 8))
        shape.finish(color=color, width=1.2)
    else:
        _mini_star(shape, cx, cy, 6.0, color)
    shape.commit()
    return cx - 12


def _draw_pencil(shape: pymupdf.Shape, cx: float, cy: float, color: tuple[float, float, float]) -> None:
    shape.draw_line(pymupdf.Point(cx - 6.5, cy + 6.5), pymupdf.Point(cx + 4.5, cy - 4.5))
    shape.finish(color=color, width=2.0)
    shape.draw_line(pymupdf.Point(cx + 2.5, cy - 6.5), pymupdf.Point(cx + 6.5, cy - 2.5))
    shape.finish(color=color, width=2.0)
    shape.draw_polyline(
        [
            pymupdf.Point(cx - 7.5, cy + 7.5),
            pymupdf.Point(cx - 4.2, cy + 6.2),
            pymupdf.Point(cx - 6.2, cy + 4.2),
        ]
    )
    shape.finish(color=color, fill=color, width=0.6, closePath=True)


def _draw_bulb(shape: pymupdf.Shape, cx: float, cy: float, color: tuple[float, float, float]) -> None:
    shape.draw_circle(pymupdf.Point(cx, cy - 1.5), 5.0)
    shape.finish(color=color, width=1.5)
    shape.draw_line(pymupdf.Point(cx - 2.6, cy + 4.2), pymupdf.Point(cx + 2.6, cy + 4.2))
    shape.finish(color=color, width=1.4)
    shape.draw_line(pymupdf.Point(cx - 1.8, cy + 6.4), pymupdf.Point(cx + 1.8, cy + 6.4))
    shape.finish(color=color, width=1.4)
    shape.draw_line(pymupdf.Point(cx, cy - 8.2), pymupdf.Point(cx, cy - 6.6))
    shape.finish(color=color, width=1.2)


def _mini_star(shape: pymupdf.Shape, cx: float, cy: float, radius: float, color: tuple[float, float, float]) -> None:
    import math

    pts = []
    for i in range(10):
        ang = math.pi / 2 + i * math.pi / 5
        rad = radius if i % 2 == 0 else radius * 0.45
        pts.append(pymupdf.Point(cx + rad * math.cos(ang), cy - rad * math.sin(ang)))
    shape.draw_polyline(pts)
    shape.finish(color=color, width=1.2, closePath=True)


def _draw_activity(
    page: pymupdf.Page,
    box: pymupdf.Rect,
    act: dict[str, Any],
    letters: list[str],
    notes: list[dict[str, Any]],
    cfg: BrandingConfig,
) -> None:
    kind = str(act.get("type") or "prompt")
    fill = "#fff8ee" if kind == "think" else "#ffffff"
    border = cfg.brand_orange if kind == "think" else cfg.brand_primary
    if kind == "meet":
        fill = cfg.brand_soft
        border = cfg.brand_primary
    _card(page, box, fill, border)

    text_right = _step_icon(page, box, kind, cfg)
    insert_arabic(
        page,
        pymupdf.Rect(box.x0 + 12, box.y0 + 6, text_right - 4, box.y0 + 26),
        str(act.get("ar") or ""),
        fontsize=13,
        color=cfg.ink,
        weight=700,
        align="right",
    )
    insert_english(
        page,
        pymupdf.Rect(box.x0 + 12, box.y0 + 26, text_right - 4, box.y0 + 44),
        str(act.get("en") or ""),
        fontsize=10,
        color=_hex(cfg.muted),
    )

    act_letters = list(act.get("letters") or letters or [])
    lines = int(act.get("lines") or 0)
    if kind == "meet":
        cards = act_letters or letters
        if not cards:
            return
        n = len(cards)
        card_w = 132.0
        card_h = min(68.0, max(60.0, box.y1 - box.y0 - 56))
        gap = 14.0
        total_w = n * card_w + (n - 1) * gap
        # Compact outlined pair, centered in the meet card.
        start_right = box.x0 + (box.width + total_w) / 2
        top = box.y0 + 50
        for i, ch in enumerate(cards):
            right = start_right - i * (card_w + gap)
            cbox = pymupdf.Rect(right - card_w, top, right, top + card_h)
            shape = page.new_shape()
            shape.draw_rect(cbox, radius=0.14)
            shape.finish(color=_hex(cfg.brand_primary), fill=(1, 1, 1), width=1.35)
            shape.commit()
            insert_arabic(
                page,
                pymupdf.Rect(cbox.x0 + 6, cbox.y0 + 4, cbox.x1 - 6, cbox.y0 + 36),
                ch,
                fontsize=26,
                color=cfg.brand_primary,
                weight=700,
                align="center",
            )
            note = next((n for n in notes if n.get("letter") == ch), {})
            insert_arabic(
                page,
                pymupdf.Rect(cbox.x0 + 6, cbox.y0 + 34, cbox.x1 - 6, cbox.y0 + 52),
                str(note.get("ar") or ch),
                fontsize=9,
                color=cfg.ink,
                weight=700,
                align="center",
            )
            insert_english(
                page,
                pymupdf.Rect(cbox.x0 + 6, cbox.y0 + 50, cbox.x1 - 6, cbox.y1 - 4),
                str(note.get("en") or ""),
                fontsize=8,
                color=_hex(cfg.muted),
                align=pymupdf.TEXT_ALIGN_CENTER,
            )
        return

    cursor = box.y0 + 50
    if kind == "trace":
        rows = _trace_letters(act, letters)
        row_h = (box.y1 - cursor - 6) / max(len(rows), 1)
        for i, ch in enumerate(rows):
            row_top = cursor + i * row_h
            row_bottom = min(box.y1 - 4, row_top + row_h)
            note = next((n for n in notes if n.get("letter") == ch), {})
            hint_w = 118
            insert_arabic(
                page,
                pymupdf.Rect(box.x1 - hint_w, row_top + 2, box.x1 - 12, row_top + 20),
                str(note.get("ar") or ch),
                fontsize=11,
                color=cfg.brand_primary,
                weight=700,
                align="right",
            )
            insert_english(
                page,
                pymupdf.Rect(box.x1 - hint_w, row_top + 18, box.x1 - 12, row_top + 34),
                str(note.get("en") or ""),
                fontsize=9,
                color=_hex(cfg.muted),
            )
            trace_base = row_top + 28
            if act.get("show_dots", True):
                _dotted_on_line(
                    page,
                    box.x1 - hint_w - 12,
                    box.x0 + 18,
                    trace_base,
                    ch,
                    (0.68, 0.78, 0.81),
                    size=22,
                )
            write_y = row_bottom - 10
            if write_y > trace_base + 12:
                _dot_rule(page, box.x0 + 16, box.x1 - 16, write_y)
        return

    starter = str(act.get("starter") or "").strip()
    count = max(lines, 1 if kind == "think" else 2)
    if count > 0:
        gap_y = 22.0
        last = box.y1 - 16
        for i in range(count):
            yy = last - (count - 1 - i) * gap_y
            if yy >= box.y0 + 50:
                _dot_rule(page, box.x0 + 16, box.x1 - 16, yy)
                if starter and kind == "write" and i == 0:
                    insert_arabic(
                        page,
                        pymupdf.Rect(box.x0 + 16, yy - 18, box.x1 - 16, yy - 2),
                        starter,
                        fontsize=14,
                        color="#b7c9cd",
                        weight=600,
                        align="right",
                    )
