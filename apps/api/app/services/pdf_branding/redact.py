"""Cover / redact header and footer chrome on worksheet pages."""

from __future__ import annotations

from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig


def cover_chrome(page: pymupdf.Page, cfg: BrandingConfig) -> dict[str, str]:
    """
    White-out configurable top/bottom bands (and thin outer border) so a new
    overlay can be stamped. Returns any text captured from those bands first.
    """
    from app.services.pdf_branding.ocr import extract_instruction_bands

    captured = extract_instruction_bands(page, cfg)
    r = page.rect
    white = (1, 1, 1)

    header = pymupdf.Rect(r.x0, r.y0, r.x1, min(r.y0 + cfg.header_height_pt, r.y1))
    footer = pymupdf.Rect(r.x0, max(r.y0, r.y1 - cfg.footer_height_pt), r.x1, r.y1)

    # Also clear a thin outer frame so the new teal border does not double-up
    m = cfg.border_margin_pt
    bw = max(cfg.border_width_pt + 2, 3)
    strips = [
        header,
        footer,
        pymupdf.Rect(r.x0, r.y0, r.x0 + m + bw, r.y1),  # left
        pymupdf.Rect(r.x1 - m - bw, r.y0, r.x1, r.y1),  # right
    ]
    shape = page.new_shape()
    for rect in strips:
        shape.draw_rect(rect)
        shape.finish(color=white, fill=white, width=0)
    shape.commit()
    return captured


def save_compressed(doc: pymupdf.Document, path: str | Path) -> None:
    doc.save(str(path), garbage=4, deflate=True)
