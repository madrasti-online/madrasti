"""Stamp Madrasti worksheet chrome using the bundled frame template."""

from __future__ import annotations

import math
from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig, default_frame_path, default_logo_path
from app.services.pdf_branding.fonts_util import insert_naskh_html


def _rgb_css(rgb: tuple[float, float, float]) -> str:
    return f"rgb({int(rgb[0] * 255)},{int(rgb[1] * 255)},{int(rgb[2] * 255)})"


def _insert_naskh(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    text: str,
    *,
    fontsize: float,
    color: tuple[float, float, float],
    align: str = "right",
    weight: int = 700,
) -> None:
    if not (text or "").strip():
        return
    import html as _html

    safe = _html.escape(text.strip(), quote=True)
    # Mixed AR/EN: keep readable Arabic via Story; English bits stay LTR inside.
    html = (
        f'<div style="direction:rtl;text-align:{align};font-size:{fontsize}px;'
        f'font-weight:{weight};color:{_rgb_css(color)};line-height:1.25">{safe}</div>'
    )
    insert_naskh_html(page, rect, html)


def _hex_rgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def stamp_hero_header(
    page: pymupdf.Page,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
    subject: str = "",
    subject_en: str = "",
) -> None:
    """
    Compact hero: logo on the LEFT; lesson name, subject, stars, student name on the RIGHT
    at the same level — teal / orange / black — so the body keeps maximum lesson area.
    Arabic RTL on top; English under it, also RTL (right-aligned).
    """
    import html as _html

    r = page.rect
    m = float(cfg.border_margin_pt) + 6
    hero_top = r.y0 + float(cfg.hero_top_pt)
    hero_h = float(cfg.hero_height_pt)
    hero = pymupdf.Rect(r.x0 + m, hero_top, r.x1 - m, hero_top + hero_h)

    teal = _hex_rgb(cfg.brand_primary)
    orange = _hex_rgb(cfg.brand_orange)
    soft = _hex_rgb(cfg.brand_soft)
    ink = _hex_rgb(cfg.ink)
    muted = _hex_rgb(cfg.muted)
    white = (1, 1, 1)

    # Clear frame's baked header chrome so we own the hero layout
    shape = page.new_shape()
    shape.draw_rect(hero)
    shape.finish(color=white, fill=white, width=0)
    # Soft wash
    shape.draw_rect(hero, radius=0.04)
    shape.finish(color=soft, fill=soft, width=0)
    shape.commit()

    # LEFT: logo
    logo = cfg.logo_path or default_logo_path()
    logo_w, logo_h = 108.0, 52.0
    logo_rect = pymupdf.Rect(hero.x0 + 6, hero.y0 + 8, hero.x0 + 6 + logo_w, hero.y0 + 8 + logo_h)
    if logo and Path(logo).is_file():
        try:
            page.insert_image(logo_rect, filename=str(logo), keep_proportion=True)
        except Exception:
            _draw_logo_fallback(page, logo_rect, cfg)
    else:
        _draw_logo_fallback(page, logo_rect, cfg)

    # RIGHT column (same vertical band as logo) — Arabic then English under, both RTL
    right = pymupdf.Rect(logo_rect.x1 + 14, hero.y0 + 2, hero.x1 - 4, hero.y1 - 4)
    lesson_ar = (title_ar or "").strip() or cfg.brand_name_ar
    lesson_en = (title_en or "").strip()
    sub_ar = (subject or "").strip() or cfg.worksheet_badge_ar
    sub_en = (subject_en or "").strip() or cfg.worksheet_badge_en

    stack = pymupdf.Rect(right.x0, right.y0, right.x1, min(right.y1 - 18, right.y0 + 48))
    ar_safe = _html.escape(lesson_ar, quote=True)
    en_line = ""
    if lesson_en:
        en_line = (
            f'<div style="text-align:right;margin-top:1px">'
            f'<span dir="ltr" style="unicode-bidi:isolate;font-size:9px;font-weight:500;'
            f'color:{_rgb_css(muted)}">{_html.escape(lesson_en, quote=True)}</span></div>'
        )
    sub_html = (
        f'<div dir="rtl" style="font-size:9px;font-weight:600;color:{_rgb_css(teal)};'
        f'text-align:right;margin-top:3px">{_html.escape(sub_ar, quote=True)}</div>'
    )
    if sub_en:
        sub_html += (
            f'<div style="text-align:right;margin-top:1px">'
            f'<span dir="ltr" style="unicode-bidi:isolate;font-size:8px;font-weight:500;'
            f'color:{_rgb_css(muted)}">{_html.escape(sub_en, quote=True)}</span></div>'
        )
    insert_naskh_html(
        page,
        stack,
        f'<div dir="rtl" style="text-align:right">'
        f'<div style="font-size:13px;font-weight:700;color:{_rgb_css(ink)};text-align:right">{ar_safe}</div>'
        f"{en_line}{sub_html}</div>",
    )

    # Stars (orange) + student name on one row under the title stack
    row_y = stack.y1 + 2
    if cfg.show_stars:
        _draw_rating_stars(page, right.x0 + 4, row_y, orange, count=5, size=9)

    # Student name field on the far right of the row
    name_label = cfg.student_name_label
    field = pymupdf.Rect(right.x1 - 160, row_y - 1, right.x1, row_y + 16)
    _insert_naskh(page, field, f"{name_label} .........", fontsize=10, color=ink, align="right", weight=500)

    # Orange accent rule under hero (saves a clear split before lesson body)
    rule_y = hero.y1 + 2
    rshape = page.new_shape()
    rshape.draw_line(pymupdf.Point(hero.x0, rule_y), pymupdf.Point(hero.x1, rule_y))
    rshape.finish(color=orange, width=1.6)
    # Thin teal companion line
    rshape.draw_line(pymupdf.Point(hero.x0, rule_y + 2.2), pymupdf.Point(hero.x1, rule_y + 2.2))
    rshape.finish(color=teal, width=0.7)
    rshape.commit()


def write_lesson_name(
    page: pymupdf.Page,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
    subject: str = "",
) -> None:
    """Back-compat wrapper → compact hero header."""
    stamp_hero_header(page, cfg, title_ar=title_ar, title_en=title_en, subject=subject)


def apply_frame_with_body(
    src_doc: pymupdf.Document,
    page_index: int,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
    subject: str = "",
) -> pymupdf.Document:
    """
    Build one branded page: template frame + compact hero (logo | lesson info)
    + source body (logo/footer cropped out).
    """
    frame_path = cfg.frame_path or default_frame_path()
    out = pymupdf.open()
    if frame_path and Path(frame_path).is_file():
        with pymupdf.open(frame_path) as frame:
            out.insert_pdf(frame, from_page=0, to_page=0)
    else:
        out.new_page(width=595, height=842)

    page = out[0]
    stamp_hero_header(page, cfg, title_ar=title_ar, title_en=title_en, subject=subject)

    src_page = src_doc[page_index]
    sr = src_page.rect
    top = float(cfg.source_top_crop_pt)
    bot = float(cfg.source_bottom_crop_pt)
    side = float(cfg.source_side_crop_pt)
    clip = pymupdf.Rect(sr.x0 + side, sr.y0 + top, sr.x1 - side, sr.y1 - bot)
    if clip.width < 40 or clip.height < 40:
        clip = sr

    # Body starts just under the orange/teal rule
    content_top = float(cfg.hero_top_pt) + float(cfg.hero_height_pt) + 10
    dest = pymupdf.Rect(
        page.rect.x0 + float(cfg.frame_content_side_pt),
        page.rect.y0 + content_top,
        page.rect.x1 - float(cfg.frame_content_side_pt),
        page.rect.y1 - float(cfg.frame_content_bottom_pt),
    )
    page.show_pdf_page(dest, src_doc, page_index, clip=clip, keep_proportion=True)
    return out


def stamp_chrome(
    page: pymupdf.Page,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
    footer_ar: str = "",
    footer_en: str = "",
    page_label: str | None = None,
    subject: str = "",
) -> None:
    """Lite in-place stamp when frame template is disabled."""
    stamp_hero_header(page, cfg, title_ar=title_ar, title_en=title_en, subject=subject or title_en)
    r = page.rect
    primary = _hex_rgb(cfg.brand_primary)
    foot_top = r.y1 - max(36.0, float(cfg.source_bottom_crop_pt))
    line = (footer_en or "").strip() or f"{cfg.site_url} | {cfg.brand_name_ar}"
    if footer_ar and footer_ar.strip():
        line = f"{footer_ar.strip()}  ·  {line}"
    if page_label:
        line = f"{line}  ·  {page_label}"
    _insert_naskh(
        page,
        pymupdf.Rect(r.x0 + 24, foot_top + 10, r.x1 - 24, r.y1 - 10),
        line,
        fontsize=9,
        color=primary,
        align="center",
        weight=500,
    )


def _draw_logo_fallback(page: pymupdf.Page, rect: pymupdf.Rect, cfg: BrandingConfig) -> None:
    shape = page.new_shape()
    shape.draw_rect(rect, radius=0.2)
    shape.finish(color=_hex_rgb(cfg.brand_primary), fill=_hex_rgb(cfg.brand_primary), width=0)
    shape.commit()
    _insert_naskh(
        page,
        rect,
        cfg.brand_name_en,
        fontsize=11,
        color=(1, 1, 1),
        align="center",
        weight=700,
    )


def _draw_rating_stars(
    page: pymupdf.Page,
    x: float,
    y: float,
    color: tuple[float, float, float],
    *,
    count: int = 5,
    size: float = 10,
) -> None:
    for i in range(count):
        cx = x + i * (size + 5) + size / 2
        cy = y + size / 2
        _star(page, cx, cy, size / 2, color, fill=False)


def _star(
    page: pymupdf.Page,
    cx: float,
    cy: float,
    radius: float,
    color: tuple[float, float, float],
    *,
    fill: bool,
) -> None:
    pts = []
    for i in range(10):
        ang = math.pi / 2 + i * math.pi / 5
        rad = radius if i % 2 == 0 else radius * 0.45
        pts.append(pymupdf.Point(cx + rad * math.cos(ang), cy - rad * math.sin(ang)))
    shape = page.new_shape()
    shape.draw_polyline(pts)
    if fill:
        shape.finish(color=color, fill=color, width=0.8, closePath=True)
    else:
        shape.finish(color=color, width=1.15, closePath=True)
    shape.commit()


def template_preview_html(cfg: BrandingConfig | None = None) -> str:
    c = cfg or BrandingConfig()
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"/><title>Worksheet hero preview</title>
<style>
  body{{margin:0;background:#eef3f5;font-family:Tahoma,'Segoe UI',sans-serif}}
  .sheet{{width:440px;min-height:600px;margin:16px auto;background:#fff;border:3px solid {c.brand_primary};
    border-radius:14px;box-sizing:border-box;padding:14px}}
  .hero{{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;
    background:{c.brand_soft};border-radius:10px;padding:10px 12px}}
  .logo{{height:48px;max-width:120px;object-fit:contain}}
  .info{{flex:1;text-align:right}}
  .lesson{{margin:0;font-size:15px;font-weight:800;color:{c.ink}}}
  .subject{{margin:3px 0 0;font-size:12px;color:{c.brand_primary}}}
  .meta{{display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:10px}}
  .stars{{color:{c.brand_orange};letter-spacing:2px;font-size:14px}}
  .student{{font-size:12px;color:{c.ink}}}
  .rule{{height:0;border-top:2px solid {c.brand_orange};border-bottom:1px solid {c.brand_primary};margin:8px 0 12px}}
  .body{{min-height:380px;border:1px dashed #d5e3e6;border-radius:8px;color:{c.muted};
    display:flex;align-items:center;justify-content:center;font-size:12px;text-align:center;padding:16px}}
  .foot{{margin-top:12px;text-align:center;font-size:12px;color:{c.brand_primary}}}
</style></head>
<body>
<div class="sheet">
  <div class="hero">
    <img class="logo" alt="Madrasti" src="https://madrasti.online/madrasti-logo.png?v=4"
      onerror="this.style.display='none'"/>
    <div class="info">
      <p class="lesson">اسم الدرس / Lesson name</p>
      <p class="subject">المادة · Subject · ورقة عمل</p>
      <div class="meta">
        <span class="stars">☆ ☆ ☆ ☆ ☆</span>
        <span class="student">الاسم : ……………</span>
      </div>
    </div>
  </div>
  <div class="rule"></div>
  <div class="body">Lesson body keeps maximum space<br/>Logo left · name / subject / stars / student on the right</div>
  <div class="foot">madrasti.online | مدرستي</div>
</div>
</body></html>"""
