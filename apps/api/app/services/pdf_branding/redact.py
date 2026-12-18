"""Cover / redact only old logo + footer chrome — keep all worksheet body data."""

from __future__ import annotations

from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig


def cover_chrome(page: pymupdf.Page, cfg: BrandingConfig) -> dict[str, str]:
    """
    White-out only the old logo corner and footer strip.
    Does NOT wipe the full header or side borders so exercise content stays.
    """
    from app.services.pdf_branding.ocr import extract_instruction_bands

    # Keep band extract heights aligned with crop sizes for OCR/title hints
    cfg.header_height_pt = cfg.source_top_crop_pt
    cfg.footer_height_pt = cfg.source_bottom_crop_pt
    captured = extract_instruction_bands(page, cfg)

    r = page.rect
    white = (1, 1, 1)
    top = max(36.0, float(cfg.source_top_crop_pt))
    bot = max(28.0, float(cfg.source_bottom_crop_pt))

    # Logo corner only (left ~38% of width × top strip) — not the whole header
    logo = pymupdf.Rect(r.x0, r.y0, r.x0 + r.width * 0.42, r.y0 + top)
    footer = pymupdf.Rect(r.x0, max(r.y0, r.y1 - bot), r.x1, r.y1)

    shape = page.new_shape()
    for rect in (logo, footer):
        shape.draw_rect(rect)
        shape.finish(color=white, fill=white, width=0)
    shape.commit()
    return captured


def save_compressed(doc: pymupdf.Document, path: str | Path) -> None:
    doc.save(str(path), garbage=4, deflate=True)
