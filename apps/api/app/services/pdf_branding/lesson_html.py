"""Copy a detected lesson into HTML. DeepSeek reads the page and must keep the same lesson."""

from __future__ import annotations

import base64
import json
import logging
import re
from pathlib import Path
from typing import Any

import httpx

from app.core.config import settings

log = logging.getLogger("pdf_branding.lesson_html")

_SCRIPT = re.compile(r"<\s*(script|iframe|object|embed)[^>]*>.*?<\s*/\s*\1\s*>", re.I | re.S)
_IMG = re.compile(r"""<img\b([^>]*?)src\s*=\s*['"]([^'"]+)['"]([^>]*)>""", re.I)


async def build_lesson_html(detected: dict[str, Any], *, use_deepseek: bool = True) -> dict[str, Any]:
    fallback = fallback_lesson_html(detected)
    if not use_deepseek:
        return fallback
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        return fallback
    try:
        copied = await _deepseek_copy_lesson(detected)
        cleaned = _normalize_lesson(copied, detected, fallback)
        if cleaned.get("html"):
            return cleaned
    except Exception as exc:  # noqa: BLE001
        log.warning("DeepSeek lesson copy failed, using detected copy: %s", exc)
    return fallback


def fallback_lesson_html(detected: dict[str, Any]) -> dict[str, Any]:
    """Deterministic copy from pictures and nearby labels when the model is unavailable."""
    placements = list(detected.get("placements") or [])
    lines = list(detected.get("text_lines") or [])
    rows = _placement_rows(placements)
    used_lines: set[int] = set()
    parts = ['<div dir="rtl" style="font-family:PlaypenSansArabic;color:#16343a">']
    title_ar, title_en = _guess_titles(lines, detected)
    cursor_y = 0.0
    events: list[tuple[float, str, Any]] = []
    for row in rows:
        events.append((float(row[0]["bbox"][1]), "row", row))
    for idx, line in enumerate(lines):
        if _is_chrome_line(line):
            used_lines.add(idx)
            continue
        events.append((float(line["bbox"][1]), "line", idx))
    events.sort(key=lambda item: item[0])
    for _y, kind, payload in events:
        if kind == "line":
            idx = int(payload)
            if idx in used_lines:
                continue
            line = lines[idx]
            if _line_belongs_to_picture(line, placements):
                used_lines.add(idx)
                continue
            used_lines.add(idx)
            parts.append(
                f'<p style="text-align:right;font-size:13px;font-weight:700;margin:8px 0 4px">{_esc(line["text"])}</p>'
            )
            cursor_y = float(line["bbox"][3])
        else:
            row = payload
            cells = []
            for item in sorted(row, key=lambda pic: -float(pic["bbox"][0])):
                label = _label_under(item, lines)
                cells.append(
                    '<td style="text-align:center;padding:4px">'
                    f'<img src="{_esc(item["id"])}" width="58" height="58"/>'
                    f'<div style="font-size:13px;font-weight:700;margin-top:3px">{_esc(label)}</div>'
                    "</td>"
                )
            parts.append('<table style="width:100%;border-spacing:6px" dir="rtl"><tr>' + "".join(cells) + "</tr></table>")
    if not rows and not any(kind == "line" for _y, kind, _payload in events):
        body = (detected.get("ocr_text") or detected.get("raw_text") or "").strip()
        if body:
            parts.append(f'<p style="text-align:right;white-space:pre-wrap">{_esc(body[:1800])}</p>')
    parts.append('<p style="border-bottom:1px dotted #9bb8be;height:16px;margin:10px 0 0"></p>')
    parts.append("</div>")
    return {
        "title_ar": title_ar,
        "title_en": title_en,
        "letters": _letters_from_title(title_ar),
        "html": "".join(parts),
        "copied": True,
        "asset_dir": detected.get("asset_dir") or "",
        "images": detected.get("images") or [],
    }


async def _deepseek_copy_lesson(detected: dict[str, Any]) -> dict[str, Any]:
    preview = Path(str(detected.get("preview_path") or ""))
    if not preview.is_file():
        raise FileNotFoundError("lesson preview missing")
    image_b64 = base64.b64encode(preview.read_bytes()).decode("ascii")
    inventory = [
        {
            "id": item.get("id"),
            "label": item.get("label") or "",
            "placements": [p.get("bbox") for p in detected.get("placements") or [] if p.get("id") == item.get("id")],
        }
        for item in detected.get("images") or []
    ]
    system = (
        "You copy children's worksheets for Madrasti.online. "
        "Read the page image and COPY that lesson. Do not invent a new lesson. "
        "Keep the same title, activities, order, words, letters, pictures, blanks, and writing lines. "
        "Do not add tracing, matching, thinking questions, or drills that are not on the page. "
        "Do not drop pictures. Reuse a picture when the page repeats it. "
        "Leave the source logo, website, name line, date line, stars, and footer advertisement out. "
        "The PDF header already prints the title, letters, name, and stars, so do not repeat those in html. "
        "Start the html with the first activity. Keep the lesson compact enough for the page. "
        "Return JSON only with keys: title_ar, title_en, letters, html. "
        "letters is an array of the lesson letters if the page is about letters, otherwise []. "
        "html is one body fragment, dir=rtl, using tables for rows. "
        "Use only these image files, exactly as named: "
        + ", ".join(str(item.get("id")) for item in detected.get("images") or [])
        + ". "
        "Example picture tag: <img src=\"img-21.png\" width=\"62\" height=\"62\"/>. "
        "Use Playpen-friendly inline styles, Arabic first, English under or beside it. "
        "Keep dashed first-letter boxes and blank write lines. "
        "Do not use flex, grid, script, or external images. "
        "Tables must use style=\"width:100%\". Do not use width, cellspacing, or cellpadding attributes. "
        "Put a first-letter blank on the same line as the remaining letters. "
        "Table cells render left to right. The first cell is on the left. Copy each source row from left to right. "
        "Each image id belongs to the picture label in the inventory. Use that exact image id beside that label."
    )
    user_text = json.dumps(
        {
            "source_name": detected.get("source_name"),
            "images": inventory,
            "text_layer": (detected.get("raw_text") or "")[:2500],
            "ocr_text": (detected.get("ocr_text") or "")[:2000],
            "rules": [
                "Copy the lesson on the page image",
                "Same activities and same answers blanks",
                "Pictures must stay with their words",
                "No new activity",
            ],
        },
        ensure_ascii=False,
    )
    payload = {
        "model": settings.study_deepseek_model,
        "messages": [
            {"role": "system", "content": system},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": user_text},
                    {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"}},
                ],
            },
        ],
        "response_format": {"type": "json_object"},
        "thinking": {"type": "disabled"},
        "max_tokens": 3500,
        "temperature": 0.1,
    }
    timeout = getattr(settings, "study_deepseek_timeout_seconds", 120)
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{settings.study_deepseek_base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {(settings.study_deepseek_api_key or '').strip()}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
    if res.status_code >= 400:
        raise RuntimeError(f"DeepSeek error {res.status_code}: {res.text[:300]}")
    body = res.json()
    content = (((body.get("choices") or [{}])[0].get("message") or {}).get("content")) or "{}"
    return json.loads(content)


def _normalize_lesson(copied: dict[str, Any], detected: dict[str, Any], fallback: dict[str, Any]) -> dict[str, Any]:
    allowed = {str(item.get("id")) for item in detected.get("images") or [] if item.get("id")}
    html = _sanitize_html(str(copied.get("html") or ""), allowed)
    html = _repair_picture_labels(html, detected)
    if detected.get("images") and not any(img_id in html for img_id in allowed):
        return fallback
    title_ar = str(copied.get("title_ar") or "").strip() or str(fallback.get("title_ar") or "")
    title_en = str(copied.get("title_en") or "").strip() or str(fallback.get("title_en") or "")
    letters = []
    raw_letters = copied.get("letters")
    if isinstance(raw_letters, list):
        letters = [str(ch).strip() for ch in raw_letters if str(ch).strip()][:5]
    if not html.strip():
        return fallback
    return {
        "title_ar": title_ar[:160],
        "title_en": title_en[:160],
        "letters": letters,
        "html": html,
        "copied": True,
        "asset_dir": detected.get("asset_dir") or "",
        "images": detected.get("images") or [],
    }


def _sanitize_html(html: str, allowed: set[str]) -> str:
    text = html.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:html)?", "", text).strip()
        text = re.sub(r"```$", "", text).strip()
    text = _SCRIPT.sub("", text)
    text = re.sub(
        r'<span\b[^>]*border-radius:\s*50%[^>]*>\s*</span>',
        "•",
        text,
        flags=re.I,
    )
    text = re.sub(r"<h1\b[^>]*>.*?</h1>", "", text, flags=re.I | re.S)
    text = re.sub(
        r"<table\b[^>]*>[\s\S]{0,500}?(?:الاسم|التاريخ|Name|Date)[\s\S]{0,500}?</table>",
        "",
        text,
        flags=re.I,
    )

    def keep_img(match: re.Match[str]) -> str:
        src = Path(match.group(2)).name
        if src not in allowed:
            return ""
        return f'<img src="{src}" width="48" height="48"/>'

    return normalize_story_html(_IMG.sub(keep_img, text))


def _repair_picture_labels(html: str, detected: dict[str, Any]) -> str:
    label_to_id = {
        str(item.get("label") or "").lower(): str(item.get("id"))
        for item in detected.get("images") or []
        if item.get("label") and item.get("id")
    }
    if not label_to_id:
        return html

    def fix_cell(match: re.Match[str]) -> str:
        block = match.group(0)
        if "<img" not in block:
            return block
        words = [word.lower() for word in re.findall(r"[A-Za-z]{3,}", block)]
        hit = next((word for word in words if word in label_to_id), "")
        if not hit:
            return block
        return re.sub(r'src="[^"]+"', f'src="{label_to_id[hit]}"', block, count=1)

    return re.sub(r"<td\b[^>]*>.*?</td>", fix_cell, html, flags=re.I | re.S)


def normalize_story_html(html: str) -> str:
    """PyMuPDF Story collapses tables that use width/cellspacing attributes."""

    def fix_table(match: re.Match[str]) -> str:
        tag = match.group(0)
        tag = re.sub(r'\s(?:cellspacing|cellpadding)="[^"]*"', "", tag, flags=re.I)
        width = re.search(r'\swidth="([^"]+)"', tag, flags=re.I)
        tag = re.sub(r'\swidth="[^"]*"', "", tag, flags=re.I)
        style_match = re.search(r'style="([^"]*)"', tag, flags=re.I)
        css = style_match.group(1) if style_match else ""
        if width and "width:" not in css:
            css = f"width:{width.group(1)};{css}"
        if "width:" not in css:
            css = f"width:100%;{css}"
        if "border-spacing" not in css:
            css = f"{css};border-spacing:6px" if css else "border-spacing:6px"
        if style_match:
            return re.sub(r'style="[^"]*"', f'style="{css}"', tag, count=1, flags=re.I)
        return tag[:-1] + f' style="{css}">'

    return re.sub(r"<table\b[^>]*>", fix_table, html or "", flags=re.I)


def _placement_rows(placements: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    rows: list[list[dict[str, Any]]] = []
    for item in placements:
        y = float(item["bbox"][1])
        if rows and abs(y - float(rows[-1][0]["bbox"][1])) <= 16:
            rows[-1].append(item)
        else:
            rows.append([item])
    return rows


def _label_under(item: dict[str, Any], lines: list[dict[str, Any]]) -> str:
    x0, _y0, x1, y1 = (float(v) for v in item["bbox"])
    best = ""
    best_dy = 40.0
    for line in lines:
        lx0, ly0, lx1, _ly1 = (float(v) for v in line["bbox"])
        if ly0 < y1 - 2 or ly0 > y1 + 36:
            continue
        if lx1 < x0 - 8 or lx0 > x1 + 8:
            continue
        dy = ly0 - y1
        if dy < best_dy:
            best_dy = dy
            best = str(line.get("text") or "")
    return best


def _line_belongs_to_picture(line: dict[str, Any], placements: list[dict[str, Any]]) -> bool:
    lx0, ly0, lx1, _ly1 = (float(v) for v in line["bbox"])
    for item in placements:
        x0, _y0, x1, y1 = (float(v) for v in item["bbox"])
        if y1 - 2 <= ly0 <= y1 + 36 and not (lx1 < x0 - 8 or lx0 > x1 + 8):
            return True
    return False


def _is_chrome_line(line: dict[str, Any]) -> bool:
    text = str(line.get("text") or "")
    y = float(line["bbox"][1])
    if y < 48 and float(line.get("size") or 0) <= 11:
        return True
    if re.search(r"الاسم|Name|التاريخ|Date", text, re.I):
        return True
    return y > 740


def _guess_titles(lines: list[dict[str, Any]], detected: dict[str, Any]) -> tuple[str, str]:
    title_ar = ""
    title_en = ""
    for line in lines:
        if float(line["bbox"][1]) > 90:
            break
        text = str(line.get("text") or "").strip()
        if not text or _is_chrome_line(line):
            continue
        if re.search(r"[\u0600-\u06FF]", text) and not title_ar and float(line.get("size") or 0) >= 12:
            title_ar = text
        elif re.search(r"[A-Za-z]", text) and not title_en:
            title_en = text
    if not title_ar:
        title_ar = Path(str(detected.get("source_name") or "worksheet")).stem.replace("-", " ")
    return title_ar[:160], title_en[:160]


def _letters_from_title(title: str) -> list[str]:
    found = re.findall(r"[\u0621-\u064A]", title or "")
    # Titles like "اختبار الحروف ا ب ت ث ج" end with spaced letters.
    tail = re.findall(r"(?:^|\s)([\u0621-\u064A])(?=\s|$)", title or "")
    return tail[:5] if len(tail) >= 2 else []


def _esc(value: object) -> str:
    import html as _html

    return _html.escape("" if value is None else str(value), quote=True)
