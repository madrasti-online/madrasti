"""Stamp Madrasti worksheet chrome (logo, stars, bilingual header/footer)."""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig, default_logo_path

_FONT_CANDIDATES = [
    Path(r"C:\Windows\Fonts\tahoma.ttf"),
    Path(r"C:\Windows\Fonts\arial.ttf"),
    Path(r"C:\Windows\Fonts\arabtype.ttf"),
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf"),
    Path("/usr/share/fonts/truetype/freefont/FreeSans.ttf"),
]


@lru_cache(maxsize=1)
def _arabic_fontfile() -> str | None:
    for p in _FONT_CANDIDATES:
        if p.is_file():
            return str(p)
    return None


def _shape_arabic(text: str) -> str:
    """Reshape + bidi so Arabic renders correctly with simple PDF fonts."""
    if not text or not any("\u0600" <= ch <= "\u06FF" for ch in text):
        return text
    try:
        import arabic_reshaper
        from bidi.algorithm import get_display

        return get_display(arabic_reshaper.reshape(text))
    except Exception:
        return text


def _insert_textbox(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    text: str,
    *,
    fontsize: float,
    color: tuple[float, float, float],
    align: int,
) -> None:
    fontfile = _arabic_fontfile()
    shaped = _shape_arabic(text)
    kwargs: dict = {
        "fontsize": fontsize,
        "color": color,
        "align": align,
    }
    if fontfile:
        kwargs["fontfile"] = fontfile
        kwargs["fontname"] = "madrasti-ar"
    else:
        kwargs["fontname"] = "helv"
    page.insert_textbox(rect, shaped, **kwargs)


def _insert_text(
    page: pymupdf.Page,
    point: pymupdf.Point,
    text: str,
    *,
    fontsize: float,
    color: tuple[float, float, float],
) -> None:
    fontfile = _arabic_fontfile()
    shaped = _shape_arabic(text)
    if fontfile:
        page.insert_text(
            point,
            shaped,
            fontsize=fontsize,
            color=color,
            fontfile=fontfile,
            fontname="madrasti-ar",
        )
    else:
        page.insert_text(point, shaped, fontsize=fontsize, color=color, fontname="helv")


def _hex_rgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def stamp_chrome(
    page: pymupdf.Page,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
    footer_ar: str = "",
    footer_en: str = "",
    page_label: str | None = None,
) -> None:
    """Draw branded header/footer/border/stars onto an already-covered page."""
    r = page.rect
    primary = _hex_rgb(cfg.brand_primary)
    dark = _hex_rgb(cfg.brand_dark)
    muted = _hex_rgb(cfg.muted)
    ink = _hex_rgb(cfg.ink)
    soft = _hex_rgb(cfg.brand_soft)

    shape = page.new_shape()

    # Rounded teal border
    m = cfg.border_margin_pt
    border = pymupdf.Rect(r.x0 + m, r.y0 + m, r.x1 - m, r.y1 - m)
    shape.draw_rect(border, radius=0.02)
    shape.finish(color=primary, width=cfg.border_width_pt)

    # Soft header wash
    header_bottom = r.y0 + cfg.header_height_pt
    wash = pymupdf.Rect(r.x0 + m + 2, r.y0 + m + 2, r.x1 - m - 2, header_bottom - 4)
    shape.draw_rect(wash, radius=0.04)
    shape.finish(color=soft, fill=soft, width=0)

    # Decorative star-dots in header
    if cfg.show_star_dots:
        _draw_star_dots(shape, wash, primary)

    shape.commit()

    # Logo
    logo = cfg.logo_path or default_logo_path()
    logo_w = 88.0
    logo_h = 44.0
    logo_rect = pymupdf.Rect(r.x0 + m + 12, r.y0 + m + 10, r.x0 + m + 12 + logo_w, r.y0 + m + 10 + logo_h)
    if logo and Path(logo).is_file():
        try:
            page.insert_image(logo_rect, filename=str(logo), keep_proportion=True)
        except Exception:
            _draw_logo_fallback(page, logo_rect, cfg)

    # Titles (RTL-friendly: Arabic first on the right side)
    title_x1 = r.x1 - m - 14
    title_box = pymupdf.Rect(r.x0 + m + 110, r.y0 + m + 8, title_x1, r.y0 + m + 48)
    ar = (title_ar or "").strip() or cfg.brand_name_ar
    en = (title_en or "").strip()
    _insert_textbox(page, title_box, ar, fontsize=13, color=ink, align=pymupdf.TEXT_ALIGN_RIGHT)
    if en:
        en_box = pymupdf.Rect(title_box.x0, title_box.y1 - 2, title_box.x1, title_box.y1 + 14)
        _insert_textbox(page, en_box, en, fontsize=8.5, color=muted, align=pymupdf.TEXT_ALIGN_RIGHT)

    # WORKSHEET badge
    badge_w, badge_h = 118, 16
    badge = pymupdf.Rect(title_x1 - badge_w, r.y0 + m + 52, title_x1, r.y0 + m + 52 + badge_h)
    bshape = page.new_shape()
    bshape.draw_rect(badge, radius=0.5)
    bshape.finish(color=dark, fill=dark, width=0)
    bshape.commit()
    _insert_textbox(
        page,
        badge,
        f"{cfg.worksheet_badge_ar} | {cfg.worksheet_badge_en}",
        fontsize=7,
        color=(1, 1, 1),
        align=pymupdf.TEXT_ALIGN_CENTER,
    )

    # Meta row: Name / Date / Rating stars
    meta_y = r.y0 + m + 78
    _meta_field(page, r.x0 + m + 16, meta_y, "الاسم / Name", 120, muted, ink)
    _meta_field(page, r.x0 + m + 150, meta_y, "التاريخ / Date", 100, muted, ink)
    if cfg.show_stars:
        _insert_text(
            page,
            pymupdf.Point(r.x0 + m + 270, meta_y + 9),
            "تقييمي / Rating",
            fontsize=8,
            color=muted,
        )
        _draw_rating_stars(page, r.x0 + m + 360, meta_y + 2, primary)

    # Header rule
    rule_y = header_bottom - 6
    rshape = page.new_shape()
    rshape.draw_line(pymupdf.Point(r.x0 + m + 10, rule_y), pymupdf.Point(r.x1 - m - 10, rule_y))
    rshape.finish(color=primary, width=1.4)
    rshape.commit()

    # Footer
    foot_top = r.y1 - cfg.footer_height_pt
    fshape = page.new_shape()
    fshape.draw_line(pymupdf.Point(r.x0 + m + 10, foot_top + 8), pymupdf.Point(r.x1 - m - 10, foot_top + 8))
    fshape.finish(color=_hex_rgb("#e5edf0"), width=1)
    fshape.commit()

    line_ar = (footer_ar or "").strip() or f"{cfg.brand_name_ar} — نتعلّم، ننتمي، ننمو"
    line_en = (footer_en or "").strip() or f"{cfg.site_url} · Learning. Belonging. Growing."
    _insert_textbox(
        page,
        pymupdf.Rect(r.x0 + m + 12, foot_top + 12, r.x1 - m - 12, foot_top + 26),
        line_ar,
        fontsize=8,
        color=muted,
        align=pymupdf.TEXT_ALIGN_CENTER,
    )
    _insert_textbox(
        page,
        pymupdf.Rect(r.x0 + m + 12, foot_top + 26, r.x1 - m - 12, foot_top + 40),
        line_en if not page_label else f"{line_en}  ·  {page_label}",
        fontsize=7.5,
        color=primary,
        align=pymupdf.TEXT_ALIGN_CENTER,
    )


def _meta_field(
    page: pymupdf.Page,
    x: float,
    y: float,
    label: str,
    width: float,
    muted: tuple[float, float, float],
    ink: tuple[float, float, float],
) -> None:
    _insert_text(page, pymupdf.Point(x, y + 9), label, fontsize=8, color=muted)
    shape = page.new_shape()
    shape.draw_line(pymupdf.Point(x + 70, y + 10), pymupdf.Point(x + width, y + 10))
    shape.finish(color=ink, width=0.6)
    shape.commit()


def _draw_rating_stars(
    page: pymupdf.Page,
    x: float,
    y: float,
    color: tuple[float, float, float],
    *,
    count: int = 3,
    size: float = 10,
) -> None:
    for i in range(count):
        cx = x + i * (size + 6) + size / 2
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
        shape.finish(color=color, width=1.1, closePath=True)
    shape.commit()


def _draw_star_dots(shape: pymupdf.Shape, area: pymupdf.Rect, color: tuple[float, float, float]) -> None:
    # Sparse decorative dots / tiny stars in the header wash
    seeds = [
        (0.12, 0.25),
        (0.22, 0.55),
        (0.35, 0.18),
        (0.48, 0.62),
        (0.58, 0.28),
        (0.70, 0.50),
        (0.82, 0.22),
        (0.90, 0.58),
    ]
    for fx, fy in seeds:
        cx = area.x0 + area.width * fx
        cy = area.y0 + area.height * fy
        shape.draw_circle(pymupdf.Point(cx, cy), 1.2)
        shape.finish(color=color, fill=color, width=0)


def _draw_logo_fallback(page: pymupdf.Page, rect: pymupdf.Rect, cfg: BrandingConfig) -> None:
    shape = page.new_shape()
    shape.draw_rect(rect, radius=0.2)
    shape.finish(color=_hex_rgb(cfg.brand_primary), fill=_hex_rgb(cfg.brand_primary), width=0)
    shape.commit()
    _insert_textbox(
        page,
        rect,
        cfg.brand_name_en,
        fontsize=11,
        color=(1, 1, 1),
        align=pymupdf.TEXT_ALIGN_CENTER,
    )


def template_preview_html(cfg: BrandingConfig | None = None) -> str:
    """HTML snippet for admin live preview (mirrors stamp layout)."""
    c = cfg or BrandingConfig()
    stars = (
        '<span style="letter-spacing:4px;color:%s;font-size:16px">☆ ☆ ☆</span>' % c.brand_primary
        if c.show_stars
        else ""
    )
    dots = ""
    if c.show_star_dots:
        dots = "".join(
            f'<span style="position:absolute;left:{p}%;top:{t}%;width:4px;height:4px;'
            f'border-radius:50%;background:{c.brand_primary};opacity:.35"></span>'
            for p, t in ((8, 20), (18, 55), (30, 15), (55, 40), (72, 18), (88, 50))
        )
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"/><title>Worksheet template preview</title>
<style>
  body{{margin:0;background:#eef3f5;font-family:Tahoma,'Segoe UI',sans-serif}}
  .sheet{{width:420px;min-height:594px;margin:16px auto;background:#fff;border:2px solid {c.brand_primary};
    border-radius:12px;position:relative;box-sizing:border-box;padding:14px}}
  .wash{{background:{c.brand_soft};border-radius:8px;padding:10px 12px 14px;position:relative;margin-bottom:10px}}
  .row{{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}}
  .logo{{height:40px;max-width:100px;object-fit:contain}}
  .titles{{text-align:right}}
  .titles h1{{margin:0;font-size:15px;color:{c.ink}}}
  .titles p{{margin:2px 0 0;font-size:11px;color:{c.muted}}}
  .badge{{display:inline-block;margin-top:6px;background:{c.brand_dark};color:#fff;font-size:10px;
    padding:3px 10px;border-radius:999px}}
  .meta{{display:flex;gap:16px;margin-top:12px;font-size:11px;color:{c.muted};align-items:center}}
  .meta .line{{border-bottom:1px solid {c.ink};min-width:70px;height:12px;display:inline-block}}
  .rule{{height:2px;background:{c.brand_primary};margin:8px 0 12px}}
  .body{{min-height:320px;border:1px dashed #d5e3e6;border-radius:8px;color:{c.muted};
    display:flex;align-items:center;justify-content:center;font-size:12px;text-align:center;padding:16px}}
  .foot{{margin-top:14px;border-top:1px solid #e5edf0;padding-top:8px;text-align:center;
    font-size:11px;color:{c.muted}}}
  .foot a{{color:{c.brand_primary};text-decoration:none}}
</style></head>
<body>
<div class="sheet">
  <div class="wash">{dots}
    <div class="row">
      <img class="logo" alt="Madrasti" src="https://madrasti.online/madrasti-logo.png?v=4"
        onerror="this.style.display='none'"/>
      <div class="titles">
        <h1>الحروف المتشابهة: د، ذ</h1>
        <p>Similar Arabic letters: Dāl &amp; Dhāl</p>
        <span class="badge">{c.worksheet_badge_ar} | {c.worksheet_badge_en}</span>
      </div>
    </div>
    <div class="meta">
      <span>الاسم / Name <span class="line"></span></span>
      <span>التاريخ / Date <span class="line"></span></span>
      <span>تقييمي / Rating {stars}</span>
    </div>
  </div>
  <div class="rule"></div>
  <div class="body">Exercise body stays from the source worksheet.<br/>Header &amp; footer are Madrasti-branded.</div>
  <div class="foot">
    <div>{c.brand_name_ar} — نتعلّم، ننتمي، ننمو</div>
    <div><a href="https://{c.site_url}">{c.site_url}</a> · Learning. Belonging. Growing.</div>
  </div>
</div>
</body></html>"""
