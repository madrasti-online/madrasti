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
        _rule(page, box.x0 + 14, box.x1 - 14, yy, color, 1.2)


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
        return 114
    if kind == "trace":
        n = max(1, len(_trace_letters(act, letters)))
        return 46 + n * 62
    if kind in {"write", "prompt", "circle", "match", "read"}:
        return 58 + max(lines, 2) * 24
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


def _badge_label(label: str) -> str:
    trans = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
    return (label or "").translate(trans).strip() or label


def _step_badge(page: pymupdf.Page, box: pymupdf.Rect, label: str, cfg: BrandingConfig) -> float:
    if not label:
        return box.x1 - 12
    r = 11.0
    cx = box.x1 - 16
    cy = box.y0 + 18
    shape = page.new_shape()
    shape.draw_circle(pymupdf.Point(cx, cy), r)
    shape.finish(color=_hex(cfg.brand_orange), fill=_hex(cfg.brand_orange), width=0)
    shape.commit()
    shown = _badge_label(label)
    from app.services.pdf_branding.fonts_util import arabic_bold

    fontfile = arabic_bold()
    kwargs = {"fontsize": 11, "color": (1, 1, 1)}
    if fontfile:
        kwargs["fontfile"] = fontfile
        kwargs["fontname"] = "playpen-badge"
    # Center the digit in the orange circle.
    tw = 6.2 * max(len(shown), 1)
    page.insert_text(pymupdf.Point(cx - tw / 2, cy + 4), shown, **kwargs)
    return cx - r - 8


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

    text_right = _step_badge(page, box, str(act.get("n") or ""), cfg)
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
    teal = _hex(cfg.brand_primary)

    if kind == "meet":
        cards = act_letters or letters
        if not cards:
            return
        gap = 10
        n = len(cards)
        card_w = (box.width - 24 - gap * (n - 1)) / n
        top = box.y0 + 50
        for i, ch in enumerate(cards):
            right = box.x1 - 12 - i * (card_w + gap)
            cbox = pymupdf.Rect(right - card_w, top, right, min(box.y1 - 10, top + 68))
            _card(page, cbox, "#ffffff", cfg.brand_primary)
            insert_arabic(
                page,
                pymupdf.Rect(cbox.x1 - 58, cbox.y0 + 8, cbox.x1 - 8, cbox.y1 - 8),
                ch,
                fontsize=30,
                color=cfg.brand_primary,
                weight=700,
                align="center",
            )
            note = next((n for n in notes if n.get("letter") == ch), {})
            insert_arabic(
                page,
                pymupdf.Rect(cbox.x0 + 8, cbox.y0 + 10, cbox.x1 - 62, cbox.y0 + 36),
                str(note.get("ar") or ch),
                fontsize=12,
                color=cfg.ink,
                weight=700,
                align="right",
            )
            insert_english(
                page,
                pymupdf.Rect(cbox.x0 + 8, cbox.y0 + 36, cbox.x1 - 62, cbox.y1 - 8),
                str(note.get("en") or ""),
                fontsize=10,
                color=_hex(cfg.muted),
                align=pymupdf.TEXT_ALIGN_RIGHT,
            )
        return

    cursor = box.y0 + 50
    if kind == "trace":
        rows = _trace_letters(act, letters)
        row_h = max(64.0, (box.y1 - cursor - 8) / max(len(rows), 1))
        for ch in rows:
            row_bottom = min(box.y1 - 6, cursor + row_h)
            note = next((n for n in notes if n.get("letter") == ch), {})
            hint_w = 118
            insert_arabic(
                page,
                pymupdf.Rect(box.x1 - hint_w, cursor + 4, box.x1 - 12, cursor + 24),
                str(note.get("ar") or ch),
                fontsize=11,
                color=cfg.brand_primary,
                weight=700,
                align="right",
            )
            insert_english(
                page,
                pymupdf.Rect(box.x1 - hint_w, cursor + 22, box.x1 - 12, cursor + 40),
                str(note.get("en") or ""),
                fontsize=9,
                color=_hex(cfg.muted),
            )
            trace_base = cursor + 40
            _rule(page, box.x0 + 14, box.x1 - hint_w - 8, trace_base, teal, 1.05)
            if act.get("show_dots", True):
                _dotted_on_line(
                    page,
                    box.x1 - hint_w - 12,
                    box.x0 + 18,
                    trace_base,
                    ch,
                    (0.62, 0.74, 0.78),
                    size=24,
                )
            write_y = min(row_bottom - 10, trace_base + 24)
            _rule(page, box.x0 + 14, box.x1 - 14, write_y, teal, 1.25)
            cursor = row_bottom
        return

    starter = str(act.get("starter") or "").strip()
    if starter and kind == "write":
        insert_arabic(
            page,
            pymupdf.Rect(box.x0 + 16, cursor, box.x1 - 16, cursor + 20),
            starter,
            fontsize=16,
            color="#9bb8be",
            weight=600,
            align="right",
        )
        cursor += 20

    count = max(lines, 1 if kind == "think" else 2)
    remain_top = cursor + 4
    remain_bot = box.y1 - 14
    if count > 0:
        last = box.y1 - 12
        gap_y = 20.0
        first = last - (count - 1) * gap_y
        if first < cursor + 10:
            first = cursor + 12
            gap_y = max(16.0, (last - first) / max(count - 1, 1))
        for i in range(count):
            yy = first + i * gap_y
            if yy <= box.y1 - 8:
                _rule(page, box.x0 + 16, box.x1 - 16, yy, teal, 1.25)
