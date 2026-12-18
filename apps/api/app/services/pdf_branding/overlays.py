"""Stamp Madrasti worksheet chrome using the bundled frame template."""

from __future__ import annotations

import math
from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig, default_frame_path, default_logo_path
from app.services.pdf_branding.fonts_util import insert_arabic, insert_english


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
    insert_arabic(
        page,
        rect,
        text.strip(),
        fontsize=fontsize,
        color=_rgb_css(color),
        weight=weight,
        align=align if align in ("right", "center", "left") else "right",
    )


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
    letters: list[str] | None = None,
) -> None:
    """
    Kids hero: logo on the LEFT, lesson name on the RIGHT, and the lesson
    letter(s) large in the CENTER so a child sees ز / د ذ first.
    """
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

    shape = page.new_shape()
    shape.draw_rect(hero)
    shape.finish(color=white, fill=white, width=0)
    shape.draw_rect(hero, radius=0.06)
    shape.finish(color=soft, fill=soft, width=0)
    shape.commit()

    # LEFT: logo, then worksheet badge / stars / name underneath
    logo = cfg.logo_path or default_logo_path()
    logo_w, logo_h = 112.0, 48.0
    logo_rect = pymupdf.Rect(hero.x0 + 10, hero.y0 + 8, hero.x0 + 10 + logo_w, hero.y0 + 8 + logo_h)
    if logo and Path(logo).is_file():
        try:
            page.insert_image(logo_rect, filename=str(logo), keep_proportion=True)
        except Exception:
            _draw_logo_fallback(page, logo_rect, cfg)
    else:
        _draw_logo_fallback(page, logo_rect, cfg)

    sub_ar = (subject or "").strip() or cfg.worksheet_badge_ar
    sub_en = (subject_en or "").strip() or cfg.worksheet_badge_en
    under = pymupdf.Rect(hero.x0 + 10, logo_rect.y1 + 4, hero.x0 + 188, hero.y1 - 6)
    insert_arabic(
        page,
        pymupdf.Rect(under.x0, under.y0, under.x0 + 120, under.y0 + 18),
        sub_ar,
        fontsize=12,
        color=_rgb_css(teal),
        weight=700,
        align="left",
    )
    insert_english(
        page,
        pymupdf.Rect(under.x0, under.y0 + 15, under.x1, under.y0 + 30),
        sub_en,
        fontsize=9,
        color=muted,
        align=pymupdf.TEXT_ALIGN_LEFT,
    )
    # Same line: stars on the left, الاسم + dots on the right
    meta_y = hero.y1 - 22
    if cfg.show_stars:
        _draw_rating_stars(page, hero.x0 + 10, meta_y, orange, count=5, size=10)
    insert_arabic(
        page,
        pymupdf.Rect(hero.x0 + 200, meta_y - 2, hero.x1 - 12, meta_y + 16),
        f"{cfg.student_name_label} ........................",
        fontsize=12,
        color=_rgb_css(ink),
        weight=700,
        align="right",
    )

    # RIGHT: lesson name. CENTER: big lesson letter(s), always on the page center.
    lesson_ar = (title_ar or "").strip() or cfg.brand_name_ar
    lesson_en = (title_en or "").strip()
    shown_letters = _header_letters(lesson_ar, letters)
    title_left = hero.x0 + 200
    if shown_letters:
        letter_right = _insert_hero_letters(page, hero, shown_letters, cfg, meta_y)
        title_left = max(title_left, letter_right + 10)
    right = pymupdf.Rect(title_left, hero.y0 + 12, hero.x1 - 14, meta_y - 4)
    _insert_kids_title(page, right, lesson_ar, lesson_en, cfg, hide_letters=bool(shown_letters))


def _letter_token(raw: str) -> str:
    token = (raw or "").strip()
    if not token or len(token) > 3:
        return ""
    arabic = [ch for ch in token if "\u0600" <= ch <= "\u06FF"]
    if 1 <= len(arabic) <= 2 and len(arabic) == len([ch for ch in token if not ch.isspace()]):
        return token
    return ""


def _header_letters(title_ar: str, letters: list[str] | None) -> list[str]:
    picked = [_letter_token(str(ch)) for ch in (letters or [])]
    picked = [ch for ch in picked if ch]
    if picked:
        return picked[:5]
    for sep in (":", "："):
        if sep in (title_ar or ""):
            tail = title_ar.split(sep, 1)[1]
            found = [_letter_token(part) for part in tail.replace(",", "،").split("،")]
            if found and all(found):
                return found[:5]
            break
    return []


def _insert_hero_letters(
    page: pymupdf.Page,
    hero: pymupdf.Rect,
    letters: list[str],
    cfg: BrandingConfig,
    meta_y: float,
) -> float:
    """Draw lesson letters on the page center. Returns the right edge of the letter box."""
    label = "   ".join(letters)
    n = max(len(letters), 1)
    size = 64 if n == 1 else (50 if n == 2 else (38 if n <= 4 else 32))
    desired_w = 96 if n == 1 else (128 if n == 2 else (176 if n == 3 else (196 if n == 4 else 210)))
    page_cx = page.rect.width / 2
    logo_limit = hero.x0 + 150
    title_min = 156
    letter_right_limit = hero.x1 - 14 - title_min - 10
    half = min(page_cx - logo_limit, letter_right_limit - page_cx)
    box_w = min(desired_w, max(72.0, half * 2))
    x0 = page_cx - box_w / 2
    x1 = page_cx + box_w / 2
    band_top = hero.y0 + 10
    band_bottom = meta_y - 6
    box_h = size + 16
    top = band_top + max(0, (band_bottom - band_top - box_h) / 2)
    bottom = min(band_bottom, top + box_h)
    insert_arabic(
        page,
        pymupdf.Rect(x0, top, x1, bottom),
        label,
        fontsize=size,
        color=cfg.brand_orange,
        weight=700,
        align="center",
    )
    return x1


def _insert_kids_title(
    page: pymupdf.Page,
    rect: pymupdf.Rect,
    title_ar: str,
    title_en: str,
    cfg: BrandingConfig,
    *,
    hide_letters: bool = False,
) -> None:
    head = title_ar
    if hide_letters:
        for sep in (":", "："):
            if sep in title_ar:
                left, right = title_ar.split(sep, 1)
                if right.strip():
                    head = left.strip()
                break
    insert_arabic(
        page,
        pymupdf.Rect(rect.x0, rect.y0 + 4, rect.x1, rect.y0 + 36),
        head,
        fontsize=20,
        color=cfg.brand_primary,
        weight=700,
        align="right",
    )
    en_top = rect.y0 + 38
    if title_en:
        insert_english(
            page,
            pymupdf.Rect(rect.x0, en_top, rect.x1, min(rect.y1, en_top + 22)),
            title_en,
            fontsize=12,
            color=_hex_rgb(cfg.muted),
        )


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
  .hero{{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 14px;
    background:{c.brand_soft};border-radius:10px;padding:10px 12px;position:relative}}
  .hero-letter{{position:absolute;left:50%;top:22px;transform:translateX(-50%);
    font-size:52px;font-weight:800;color:{c.brand_orange};line-height:1;direction:rtl}}
  .meta{{width:100%;display:flex;justify-content:space-between;align-items:center;margin-top:4px}}
  .brand{{width:150px;text-align:left}}
  .logo{{height:48px;max-width:120px;object-fit:contain}}
  .info{{flex:1;text-align:right}}
  .lesson{{margin:0;font-size:15px;font-weight:800;color:{c.brand_primary}}}
  .letters{{margin:2px 0 0;font-size:26px;font-weight:800;color:{c.brand_orange}}}
  .subject{{margin:6px 0 0;font-size:12px;color:{c.brand_primary};font-weight:700}}
  .stars{{color:{c.brand_orange};letter-spacing:2px;font-size:14px;margin-top:4px}}
  .student{{font-size:12px;color:{c.ink};margin-top:6px}}
  .rule{{height:0;border:none;margin:8px 0 12px}}
  .body{{min-height:380px;border:1px dashed #d5e3e6;border-radius:8px;color:{c.muted};
    display:flex;align-items:center;justify-content:center;font-size:12px;text-align:center;padding:16px}}
  .foot{{margin-top:12px;text-align:center;font-size:12px;color:{c.brand_primary}}}
</style></head>
<body>
<div class="sheet">
  <div class="hero">
    <div class="brand">
      <img class="logo" alt="Madrasti" src="https://madrasti.online/madrasti-logo.png?v=4"
        onerror="this.style.display='none'"/>
      <p class="subject">ورقة عمل<br/>WORKSHEET</p>
    </div>
    <div class="hero-letter">د   ذ</div>
    <div class="info">
      <p class="lesson">الحروف المتشابهة</p>
      <p class="subject">Similar letters: Dal and Dhal</p>
    </div>
    <div class="meta">
      <div class="stars">☆ ☆ ☆ ☆ ☆</div>
      <div class="student">........................ : الاسم</div>
    </div>
  </div>
  <div class="rule" style="border-bottom:none"></div>
  <div class="body">Kids worksheet body<br/>Logo + ورقة عمل under it · big title on the right</div>
  <div class="foot">madrasti.online | مدرستي</div>
</div>
</body></html>"""
