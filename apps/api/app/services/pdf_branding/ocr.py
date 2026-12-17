"""Text extraction with OCR fallback for image-only worksheet pages."""

from __future__ import annotations

import logging
from typing import Any

import pymupdf

from app.services.pdf_branding.config import BrandingConfig

log = logging.getLogger("pdf_branding.ocr")


def page_has_text(page: pymupdf.Page) -> bool:
    return bool((page.get_text("text") or "").strip())


def extract_band_text(page: pymupdf.Page, rect: pymupdf.Rect) -> str:
    clip = pymupdf.Rect(rect)
    text = (page.get_text("text", clip=clip) or "").strip()
    if text:
        return text
    return _ocr_clip(page, clip)


def extract_page_title(page: pymupdf.Page, cfg: BrandingConfig) -> str:
    """Title from top band (text layer or OCR)."""
    r = page.rect
    top = pymupdf.Rect(r.x0 + 20, r.y0 + 8, r.x1 - 20, r.y0 + min(cfg.header_height_pt + 20, r.height * 0.28))
    text = extract_band_text(page, top)
    return text


def extract_instruction_bands(page: pymupdf.Page, cfg: BrandingConfig) -> dict[str, str]:
    r = page.rect
    header = pymupdf.Rect(r.x0, r.y0, r.x1, r.y0 + cfg.header_height_pt)
    footer = pymupdf.Rect(r.x0, r.y1 - cfg.footer_height_pt, r.x1, r.y1)
    # Mid-upper instruction strip just under header (common for bilingual how-to lines)
    mid = pymupdf.Rect(r.x0 + 24, r.y0 + cfg.header_height_pt, r.x1 - 24, r.y0 + cfg.header_height_pt + 90)
    return {
        "header": extract_band_text(page, header),
        "footer": extract_band_text(page, footer),
        "instructions": extract_band_text(page, mid),
    }


def _ocr_clip(page: pymupdf.Page, clip: pymupdf.Rect) -> str:
    # 1) PyMuPDF Tesseract integration
    try:
        tp = page.get_textpage_ocr(dpi=200, language="ara+eng", full=False)  # type: ignore[attr-defined]
        text = (page.get_text("text", clip=clip, textpage=tp) or "").strip()
        if text:
            return text
    except Exception as exc:  # noqa: BLE001
        log.debug("pymupdf OCR unavailable: %s", exc)

    # 2) pytesseract on a pixmap
    try:
        import pytesseract
        from PIL import Image
        import io

        pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=clip, alpha=False)
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        text = (pytesseract.image_to_string(img, lang="ara+eng") or "").strip()
        return text
    except Exception as exc:  # noqa: BLE001
        log.debug("pytesseract OCR unavailable: %s", exc)
        return ""


def extract_full_page_text(page: pymupdf.Page) -> str:
    text = (page.get_text("text") or "").strip()
    if text:
        return text
    return _ocr_clip(page, page.rect)
