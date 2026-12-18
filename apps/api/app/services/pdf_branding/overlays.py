"""Stamp Madrasti worksheet chrome using the bundled frame template."""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig, default_frame_path, default_logo_path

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
    kwargs: dict = {"fontsize": fontsize, "color": color, "align": align}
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
            point, shaped, fontsize=fontsize, color=color, fontfile=fontfile, fontname="madrasti-ar"
        )
    else:
        page.insert_text(point, shaped, fontsize=fontsize, color=color, fontname="helv")


def _hex_rgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))  # type: ignore[return-value]


def write_lesson_name(
    page: pymupdf.Page,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
) -> None:
    """Write the lesson / worksheet name under the frame header chrome."""
    r = page.rect
    ink = _hex_rgb(cfg.ink)
    muted = _hex_rgb(cfg.muted)
    top = float(cfg.title_band_top_pt)
    height = float(cfg.title_band_height_pt)
    side = float(cfg.frame_content_side_pt)
    box = pymupdf.Rect(r.x0 + side, r.y0 + top, r.x1 - side, r.y0 + top + height)
    ar = (title_ar or "").strip()
    en = (title_en or "").strip()
    if ar and en:
        mid = (box.y0 + box.y1) / 2
        _insert_textbox(
            page,
            pymupdf.Rect(box.x0, box.y0, box.x1, mid),
            ar,
            fontsize=12,
            color=ink,
            align=pymupdf.TEXT_ALIGN_CENTER,
        )
        _insert_textbox(
            page,
            pymupdf.Rect(box.x0, mid - 1, box.x1, box.y1),
            en,
            fontsize=8.5,
            color=muted,
            align=pymupdf.TEXT_ALIGN_CENTER,
        )
    elif ar or en:
        _insert_textbox(
            page,
            box,
            ar or en,
            fontsize=12,
            color=ink,
            align=pymupdf.TEXT_ALIGN_CENTER,
        )


def apply_frame_with_body(
    src_doc: pymupdf.Document,
    page_index: int,
    cfg: BrandingConfig,
    *,
    title_ar: str = "",
    title_en: str = "",
) -> pymupdf.Document:
    """
    Build one branded page: template frame + lesson name on top + source body
    (logo/footer cropped out of the source so only exercise data remains).
    """
    frame_path = cfg.frame_path or default_frame_path()
    out = pymupdf.open()
    if frame_path and Path(frame_path).is_file():
        with pymupdf.open(frame_path) as frame:
            out.insert_pdf(frame, from_page=0, to_page=0)
    else:
        # Fallback blank A4 if frame missing
        out.new_page(width=595, height=842)

    page = out[0]
    write_lesson_name(page, cfg, title_ar=title_ar, title_en=title_en)

    src_page = src_doc[page_index]
    sr = src_page.rect
    top = float(cfg.source_top_crop_pt)
    bot = float(cfg.source_bottom_crop_pt)
    side = float(cfg.source_side_crop_pt)
    clip = pymupdf.Rect(
        sr.x0 + side,
        sr.y0 + top,
        sr.x1 - side,
        sr.y1 - bot,
    )
    if clip.width < 40 or clip.height < 40:
        clip = sr

    dest = pymupdf.Rect(
        page.rect.x0 + float(cfg.frame_content_side_pt),
        page.rect.y0 + float(cfg.frame_content_top_pt),
        page.rect.x1 - float(cfg.frame_content_side_pt),
        page.rect.y1 - float(cfg.frame_content_bottom_pt),
    )
    # Keep aspect: fit body into dest without stretching oddly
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
) -> None:
    """
    Lite in-place stamp used when frame template is disabled:
    cover only logo+footer regions, then stamp logo, lesson name, footer.
    """
    r = page.rect
    primary = _hex_rgb(cfg.brand_primary)
    muted = _hex_rgb(cfg.muted)
    ink = _hex_rgb(cfg.ink)

    # Logo only
    logo = cfg.logo_path or default_logo_path()
    logo_w, logo_h = 96.0, 48.0
    logo_rect = pymupdf.Rect(r.x0 + 18, r.y0 + 14, r.x0 + 18 + logo_w, r.y0 + 14 + logo_h)
    if logo and Path(logo).is_file():
        try:
            page.insert_image(logo_rect, filename=str(logo), keep_proportion=True)
        except Exception:
            _draw_logo_fallback(page, logo_rect, cfg)

    write_lesson_name(page, cfg, title_ar=title_ar, title_en=title_en)

    foot_top = r.y1 - max(36.0, float(cfg.source_bottom_crop_pt))
    line = (footer_en or "").strip() or f"{cfg.site_url} | {cfg.brand_name_ar}"
    if footer_ar and footer_ar.strip():
        line = f"{footer_ar.strip()}  ·  {line}"
    if page_label:
        line = f"{line}  ·  {page_label}"
    _insert_textbox(
        page,
        pymupdf.Rect(r.x0 + 24, foot_top + 10, r.x1 - 24, r.y1 - 10),
        line,
        fontsize=9,
        color=primary,
        align=pymupdf.TEXT_ALIGN_CENTER,
    )
    # silence unused in lite mode
    _ = (muted, ink)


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


def template_preview_html(cfg: BrandingConfig | None = None) -> str:
    """Admin live preview describing the frame template behavior."""
    c = cfg or BrandingConfig()
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"/><title>Worksheet frame preview</title>
<style>
  body{{margin:0;background:#eef3f5;font-family:Tahoma,'Segoe UI',sans-serif}}
  .sheet{{width:420px;min-height:594px;margin:16px auto;background:#fff;border:3px solid {c.brand_primary};
    border-radius:14px;position:relative;box-sizing:border-box;padding:14px}}
  .top{{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}}
  .logo{{height:42px;max-width:110px;object-fit:contain}}
  .name{{font-size:12px;color:{c.ink}}}
  .stars{{color:{c.brand_primary};letter-spacing:3px;font-size:14px;margin-top:6px}}
  .rule{{border-top:1px dotted #9bb8be;margin:10px 0 8px}}
  .lesson{{text-align:center;font-weight:700;color:{c.ink};font-size:14px;margin:6px 0 10px}}
  .lesson small{{display:block;font-weight:500;color:{c.muted};font-size:11px;margin-top:2px}}
  .body{{min-height:360px;border:1px dashed #d5e3e6;border-radius:8px;color:{c.muted};
    display:flex;align-items:center;justify-content:center;font-size:12px;text-align:center;padding:16px}}
  .foot{{margin-top:12px;text-align:center;font-size:12px;color:{c.brand_primary}}}
</style></head>
<body>
<div class="sheet">
  <div class="top">
    <div>
      <img class="logo" alt="Madrasti" src="https://madrasti.online/madrasti-logo.png?v=4"
        onerror="this.style.display='none'"/>
      <div class="stars">☆☆☆☆☆</div>
    </div>
    <div class="name">الاسم : ................</div>
  </div>
  <div class="rule"></div>
  <div class="lesson">اسم الدرس / Lesson name<small>Only logo + footer are replaced on source pages</small></div>
  <div class="body">All worksheet data stays here<br/>(body from the source PDF)</div>
  <div class="foot">madrasti.online | مدرستي</div>
</div>
</body></html>"""
