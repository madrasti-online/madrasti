"""Detect a source worksheet page: text, pictures, and a preview image to copy."""

from __future__ import annotations

import io
import logging
import re
from pathlib import Path
from typing import Any

import pymupdf

from app.services.pdf_branding.ocr import extract_full_page_text

log = logging.getLogger("pdf_branding.detect")

_SKIP_LINE = re.compile(
    r"huroofkids|free printables|أوراق عمل مجانية|madrasti\.online",
    re.I,
)


def detect_page_lesson(
    page: pymupdf.Page,
    *,
    source_name: str,
    asset_dir: Path,
) -> dict[str, Any]:
    """Copy what is actually on the page: lines, pictures, and a preview for DeepSeek."""
    asset_dir.mkdir(parents=True, exist_ok=True)
    images, placements = _extract_pictures(page, asset_dir)
    text_lines = _text_lines(page)
    _label_pictures(images, placements, text_lines)
    raw_text = extract_full_page_text(page)
    ocr_text = _ocr_page(page)
    preview_path = asset_dir / "page.jpg"
    pix = page.get_pixmap(matrix=pymupdf.Matrix(1.45, 1.45), alpha=False)
    preview_path.write_bytes(pix.tobytes("jpeg"))
    return {
        "source_name": source_name,
        "raw_text": raw_text,
        "ocr_text": ocr_text,
        "text_lines": text_lines,
        "images": images,
        "placements": placements,
        "preview_path": str(preview_path),
        "asset_dir": str(asset_dir),
        "page_width": float(page.rect.width),
        "page_height": float(page.rect.height),
    }


def _extract_pictures(page: pymupdf.Page, asset_dir: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    images: list[dict[str, Any]] = []
    placements: list[dict[str, Any]] = []
    saved: dict[int, str] = {}
    doc = page.parent
    for info in page.get_image_info(xrefs=True):
        xref = int(info.get("xref") or 0)
        bbox = info.get("bbox")
        if not xref or not bbox or doc is None:
            continue
        x0, y0, x1, y1 = (float(v) for v in bbox)
        w, h = x1 - x0, y1 - y0
        if w < 18 or h < 18:
            continue
        if w > page.rect.width * 0.82 and h > page.rect.height * 0.45:
            continue
        if xref not in saved:
            name = f"img-{xref}.png"
            if not _save_xref(doc, xref, asset_dir / name):
                continue
            saved[xref] = name
            images.append({"id": name, "xref": xref})
        placements.append(
            {
                "id": saved[xref],
                "bbox": [round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)],
            }
        )
    placements.sort(key=lambda item: (item["bbox"][1], -item["bbox"][0]))
    return images, placements


def _save_xref(doc: pymupdf.Document, xref: int, path: Path) -> bool:
    try:
        extracted = doc.extract_image(xref)
        data = extracted.get("image") or b""
        ext = str(extracted.get("ext") or "").lower()
        if data and ext == "png":
            path.write_bytes(data)
            return True
        pix = pymupdf.Pixmap(doc, xref)
        if pix.n >= 5 or pix.alpha:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
        pix.save(path)
        return path.is_file()
    except Exception as exc:  # noqa: BLE001
        log.debug("picture extract failed xref=%s: %s", xref, exc)
        return False


def _label_pictures(
    images: list[dict[str, Any]],
    placements: list[dict[str, Any]],
    lines: list[dict[str, Any]],
) -> None:
    labels: dict[str, str] = {}
    for place in placements:
        label = _nearest_english(place.get("bbox") or [], lines)
        if label and place.get("id") and place["id"] not in labels:
            labels[str(place["id"])] = label
        place["label"] = label
    for image in images:
        image["label"] = labels.get(str(image.get("id") or ""), "")


def _nearest_english(bbox: list[Any], lines: list[dict[str, Any]]) -> str:
    if len(bbox) != 4:
        return ""
    x0, y0, x1, y1 = (float(v) for v in bbox)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    best = ""
    best_dist = 72.0
    for line in lines:
        text = str(line.get("text") or "").strip()
        words = re.findall(r"[A-Za-z]{3,}", text)
        if len(words) != 1 or len(text) > 18:
            continue
        lx0, ly0, lx1, ly1 = (float(v) for v in line.get("bbox") or (0, 0, 0, 0))
        dist = abs(((lx0 + lx1) / 2) - cx) + abs(((ly0 + ly1) / 2) - cy)
        if dist < best_dist:
            best_dist = dist
            best = words[0].lower()
    return best


def _text_lines(page: pymupdf.Page) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    for block in page.get_text("dict").get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            text = "".join(span.get("text", "") for span in line.get("spans", [])).strip()
            if not text or _SKIP_LINE.search(text):
                continue
            bbox = line.get("bbox") or (0, 0, 0, 0)
            size = max((float(span.get("size") or 0) for span in line.get("spans", [])), default=0)
            lines.append(
                {
                    "text": text,
                    "bbox": [round(float(v), 1) for v in bbox],
                    "size": round(size, 1),
                }
            )
    lines.sort(key=lambda item: (item["bbox"][1], -item["bbox"][0]))
    return lines


def _ocr_page(page: pymupdf.Page) -> str:
    try:
        import pytesseract
        from PIL import Image
    except Exception:
        return ""
    try:
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False)
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        return (pytesseract.image_to_string(img, lang="ara+eng") or "").strip()
    except Exception as exc:  # noqa: BLE001
        log.debug("page OCR unavailable: %s", exc)
        return ""
