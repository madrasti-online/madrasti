"""Rebuild worksheet content inside the Madrasti frame (never paste the old page)."""

from __future__ import annotations

import html as _html
from pathlib import Path
from typing import Any

import pymupdf

from app.services.pdf_branding.config import BrandingConfig, default_frame_path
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


def rebuild_worksheet_pdf(
    cfg: BrandingConfig,
    content: dict[str, Any],
) -> pymupdf.Document:
    """
    Brand-new page from the frame template + rebuilt bilingual content.
    Source PDF artwork (old logos) is never stamped.
    """
    frame_path = cfg.frame_path or default_frame_path()
    out = pymupdf.open()
    if frame_path and Path(frame_path).is_file():
        with pymupdf.open(frame_path) as frame:
            out.insert_pdf(frame, from_page=0, to_page=0)
    else:
        out.new_page(width=595, height=842)

    page = out[0]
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

    # Wipe template body noise
    shape = page.new_shape()
    shape.draw_rect(body)
    shape.finish(color=(1, 1, 1), fill=(1, 1, 1), width=0)
    shape.commit()

    teal = cfg.brand_primary
    orange = cfg.brand_orange
    soft = cfg.brand_soft
    ink = cfg.ink
    muted = cfg.muted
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

    # Ensure Noto is registered even if Story fell back (hero already embeds via htmlbox)
    _ = arabic_regular()
    return out
