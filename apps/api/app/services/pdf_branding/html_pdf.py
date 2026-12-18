"""Render a copied lesson HTML body onto branded Madrasti PDF pages."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pymupdf

from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.fonts_util import arabic_bold, arabic_regular
from app.services.pdf_branding.lesson_html import normalize_story_html
from app.services.pdf_branding.overlays import stamp_hero_header
from app.services.pdf_branding.rebuild import _draw_blank_sheet


def render_lesson_pdf(cfg: BrandingConfig, lesson: dict[str, Any]) -> pymupdf.Document:
    body_docs = _story_pages(lesson)
    out = pymupdf.open()
    try:
        letters = [str(ch) for ch in (lesson.get("letters") or []) if str(ch).strip()]
        for index in range(body_docs.page_count):
            out.new_page(width=595, height=842)
            page = out[-1]
            _draw_blank_sheet(page, cfg)
            stamp_hero_header(
                page,
                cfg,
                title_ar=str(lesson.get("title_ar") or ""),
                title_en=str(lesson.get("title_en") or ""),
                subject=cfg.worksheet_badge_ar,
                subject_en=cfg.worksheet_badge_en,
                letters=letters,
            )
            body = _body_rect(page, cfg)
            page.show_pdf_page(body, body_docs, index, keep_proportion=False)
    finally:
        body_docs.close()
    return out


def _body_rect(page: pymupdf.Page, cfg: BrandingConfig) -> pymupdf.Rect:
    top = float(cfg.hero_top_pt) + float(cfg.hero_height_pt) + 8
    bottom = page.rect.y1 - float(cfg.frame_content_bottom_pt) - 6
    side = float(cfg.frame_content_side_pt)
    return pymupdf.Rect(side, top, page.rect.x1 - side, bottom)


def _story_pages(lesson: dict[str, Any]) -> pymupdf.Document:
    html = normalize_story_html(str(lesson.get("html") or "").strip() or "<p></p>")
    if "dir=" not in html[:80]:
        html = f'<div dir="rtl">{html}</div>'
    archive = pymupdf.Archive()
    css_parts = ["* { font-family: PlaypenSansArabic, Tahoma, sans-serif; }"]
    reg = arabic_regular()
    bold = arabic_bold() or reg
    if reg:
        archive.add(Path(reg).read_bytes(), path=Path(reg).name)
        css_parts.append(
            f"@font-face {{ font-family: PlaypenSansArabic; src: url({Path(reg).name}); font-weight: 400; }}"
        )
    if bold:
        archive.add(Path(bold).read_bytes(), path=Path(bold).name)
        css_parts.append(
            f"@font-face {{ font-family: PlaypenSansArabic; src: url({Path(bold).name}); font-weight: 700; }}"
        )
    asset_dir = Path(str(lesson.get("asset_dir") or ""))
    for item in lesson.get("images") or []:
        name = str(item.get("id") or "")
        path = asset_dir / name
        if name and path.is_file():
            archive.add(path.read_bytes(), path=name)
    width, height = 551.0, 628.0
    story = pymupdf.Story(html=html, user_css="\n".join(css_parts), archive=archive)
    out_path = asset_dir / "body.pdf" if asset_dir else Path("body.pdf")
    if not asset_dir:
        out_path = Path(str(lesson.get("preview_path") or "body.pdf")).with_name("body.pdf")
    writer = pymupdf.DocumentWriter(str(out_path))
    mediabox = pymupdf.Rect(0, 0, width, height)
    where = pymupdf.Rect(8, 4, width - 8, height - 4)
    more = 1
    guard = 0
    while more and guard < 8:
        guard += 1
        device = writer.begin_page(mediabox)
        more, _filled = story.place(where)
        story.draw(device)
        writer.end_page()
    writer.close()
    rendered = pymupdf.open(out_path)
    if rendered.page_count == 0:
        rendered.new_page(width=width, height=height)
    return rendered
