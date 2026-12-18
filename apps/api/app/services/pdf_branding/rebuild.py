"""Create a brand-new Madrasti worksheet from content only (never paste the source PDF)."""

from __future__ import annotations

import html as _html
from typing import Any

import pymupdf

from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.fonts_util import arabic_regular, insert_naskh_html
from app.services.pdf_branding.overlays import stamp_hero_header


def _esc(s: object) -> str:
    return _html.escape("" if s is None else str(s), quote=True)


def _en(s: object, *, align: str = "right") -> str:
    """English under Arabic: right-aligned like RTL, letters still read LTR."""
    t = _esc(s)
    if not t:
        return ""
    return (
        f'<div style="text-align:{align};margin-top:2px">'
        f'<span dir="ltr" style="unicode-bidi:isolate;font-size:10px;color:#5a6a6e">{t}</span>'
        f"</div>"
    )


def _practice_row_html(letters: list[str], *, highlight: str, faint: str) -> str:
    cells = []
    seq = (letters * 8)[:8]
    for i, ch in enumerate(seq):
        color = highlight if i == 0 else faint
        cells.append(
            f'<td style="width:12.5%;text-align:center;font-size:22px;font-weight:700;color:{color};padding:4px 0">{_esc(ch)}</td>'
        )
    return f"<table style='width:100%;margin-top:8px;border-collapse:collapse'><tr>{''.join(cells)}</tr></table>"


def _write_lines_html(teal: str, n: int = 3) -> str:
    rows = "".join(
        f"<div style='border-bottom:1.2px solid {teal};height:22px;margin:6px 4px 0 4px'></div>" for _ in range(n)
    )
    return f"<div style='margin-top:6px'>{rows}</div>"


def _hex(c: str) -> tuple[float, float, float]:
    h = c.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def _draw_blank_sheet(page: pymupdf.Page, cfg: BrandingConfig) -> None:
    """Draw only Madrasti chrome on a blank page — no source/frame PDF pixels."""
    r = page.rect
    teal = _hex(cfg.brand_primary)
    m = float(cfg.border_margin_pt)
    shape = page.new_shape()
    # Soft page wash
    shape.draw_rect(r)
    shape.finish(color=(1, 1, 1), fill=(1, 1, 1), width=0)
    # Outer border
    shape.draw_rect(pymupdf.Rect(r.x0 + m, r.y0 + m, r.x1 - m, r.y1 - m), radius=0.02)
    shape.finish(color=teal, fill=None, width=float(cfg.border_width_pt))
    shape.commit()

    # Footer line + site text
    foot_y = r.y1 - float(cfg.frame_content_bottom_pt) + 8
    line = page.new_shape()
    line.draw_line(pymupdf.Point(r.x0 + m + 8, foot_y), pymupdf.Point(r.x1 - m - 8, foot_y))
    line.finish(color=teal, width=0.8)
    line.commit()
    footer = f"{cfg.site_url} | {cfg.brand_name_ar}"
    insert_naskh_html(
        page,
        pymupdf.Rect(r.x0 + 40, foot_y + 4, r.x1 - 40, r.y1 - m - 4),
        (
            f'<div dir="rtl" style="text-align:center;font-size:10px;font-weight:600;'
            f'color:{cfg.brand_primary}">{_esc(footer)}</div>'
        ),
    )


def rebuild_worksheet_pdf(
    cfg: BrandingConfig,
    content: dict[str, Any],
) -> pymupdf.Document:
    """
    Create a brand-new A4 worksheet.

    Source PDF is used only as text/OCR input elsewhere — never pasted, cropped,
    or stamped onto this page. Only rewritten content + Madrasti chrome appear.
    """
    out = pymupdf.open()
    out.new_page(width=595, height=842)  # blank A4 — never insert_pdf(source/frame)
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
    top = float(cfg.hero_top_pt) + float(cfg.hero_height_pt) + 10
    bottom = r.y1 - float(cfg.frame_content_bottom_pt)
    body = pymupdf.Rect(r.x0 + m, r.y0 + top, r.x1 - m, bottom)

    teal = cfg.brand_primary
    orange = cfg.brand_orange
    soft = cfg.brand_soft
    ink = cfg.ink
    faint = "#9bb8be"

    letters = list(content.get("letters") or [])
    notes = content.get("letter_notes") or []
    steps = content.get("steps") or []
    extra_steps = steps[1:] if len(steps) > 1 else steps

    letter_cards = ""
    for i, ch in enumerate(letters):
        note = notes[i] if i < len(notes) else {}
        letter_cards += f"""
        <td style="width:{100 / max(len(letters), 1):.0f}%;padding:6px;vertical-align:top">
          <div style="border:1.5px solid {teal};background:{soft};border-radius:10px;padding:10px 8px;text-align:center">
            <div style="font-size:36px;font-weight:700;color:{teal};line-height:1.1">{_esc(ch)}</div>
            <div style="font-size:11px;color:{ink};margin-top:6px;text-align:center;direction:rtl">{_esc(note.get("ar") or "")}</div>
            {_en(note.get("en") or "", align="center")}
          </div>
        </td>"""

    step_html = ""
    for idx, step in enumerate(extra_steps[:3], start=1):
        ar = _esc(step.get("ar") or "")
        en = step.get("en") or ""
        if idx == 1 and letters:
            practice = _practice_row_html(letters, highlight=orange, faint=faint)
            practice += _practice_row_html(list(reversed(letters)), highlight=faint, faint=faint)
        else:
            practice = _write_lines_html(teal, 3)
        step_html += f"""
        <div style="background:{soft};border-radius:10px;padding:10px 12px;margin:0 0 10px 0">
          <div style="font-size:13px;font-weight:700;color:{ink};text-align:right">{ar}</div>
          {_en(en)}
          {practice}
        </div>"""

    html = f"""
    <div style="direction:rtl;text-align:right;color:{ink}">
      <div style="background:{soft};border-radius:10px;padding:12px;margin-bottom:10px">
        <div style="font-size:14px;font-weight:700">{_esc(content.get("intro_ar") or "")}</div>
        {_en(content.get("intro_en") or "")}
      </div>
      {"<table style='width:100%;border-collapse:separate;border-spacing:6px 0;margin-bottom:10px'><tr>" + letter_cards + "</tr></table>" if letter_cards else ""}
      {step_html}
      <div style="border:1.5px solid {orange};background:#fff8ee;border-radius:10px;padding:12px">
        <div style="font-size:13px;font-weight:700">{_esc(content.get("think_ar") or "")}</div>
        {_en(content.get("think_en") or "")}
        {_write_lines_html(teal, 1)}
      </div>
    </div>
    """
    insert_naskh_html(page, body, html)
    _ = arabic_regular()
    return out
