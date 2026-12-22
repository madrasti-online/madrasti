"""Make outgoing HTML email readable in Gmail, including phones and Arabic.

Gmail strips inline SVG, so template icons are swapped for hosted PNG files.
A bilingual send used to concatenate two full HTML documents; Gmail then kept the
English left-to-right direction for the Arabic copy. Those documents are merged
into one message, and the Arabic part is marked right-to-left.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

ICON_BASE = "https://madrasti.online/email-icons"
ICON_VERSION = "1"
ICON_DIR = Path(__file__).resolve().parents[3] / "hub" / "public" / "email-icons"
MARKER = "<!-- madrasti-gmail:v1 -->"
_SVG_RE = re.compile(r"<svg\b[\s\S]*?</svg>", re.I)
_DOC_START_RE = re.compile(r"(?is)<!DOCTYPE\s+html|<html\b")
_BODY_RE = re.compile(r"(?is)<body\b[^>]*>(.*)</body>")
_AR_RE = re.compile(r"[\u0600-\u06FF]")
_WIDTH_RE = re.compile(r'\bwidth="(\d+)"', re.I)
_HEIGHT_RE = re.compile(r'\bheight="(\d+)"', re.I)
_FLEX_CENTER_RE = re.compile(
    r"display\s*:\s*flex\s*;\s*align-items\s*:\s*center\s*;\s*justify-content\s*:\s*center\s*;?",
    re.I,
)


def _normalize_svg(svg: str) -> str:
    return re.sub(r"\s+", " ", svg).strip()


def icon_key(svg: str) -> str:
    return hashlib.sha1(_normalize_svg(svg).encode("utf-8")).hexdigest()[:16]


def _icon_img(svg: str) -> str:
    width = _WIDTH_RE.search(svg)
    height = _HEIGHT_RE.search(svg)
    w = width.group(1) if width else "20"
    h = height.group(1) if height else w
    key = icon_key(svg)
    if not (ICON_DIR / f"{key}.png").is_file():
        key = "fallback"
    src = f"{ICON_BASE}/{key}.png?v={ICON_VERSION}"
    return (
        f'<img src="{src}" width="{w}" height="{h}" alt="" '
        f'style="display:inline-block;width:{w}px;height:{h}px;border:0;outline:none;'
        'text-decoration:none;vertical-align:middle" />'
    )


def replace_svg_icons(html: str) -> str:
    return _SVG_RE.sub(lambda m: _icon_img(m.group(0)), html or "")


def _documents(html: str) -> list[str]:
    """Split concatenated HTML documents without breaking a DOCTYPE away from its <html>."""
    raw = html or ""
    starts: list[int] = []
    for match in _DOC_START_RE.finditer(raw):
        token = match.group(0).lower()
        if token.startswith("<html"):
            before = raw[: match.start()].lower()
            if before.rfind("<!doctype") > before.rfind("</html>"):
                continue
        starts.append(match.start())
    if not starts:
        return [raw] if raw.strip() else []
    docs: list[str] = []
    for index, start in enumerate(starts):
        end = starts[index + 1] if index + 1 < len(starts) else len(raw)
        chunk = raw[start:end].strip()
        if chunk:
            docs.append(chunk)
    return docs


def _body_inner(doc: str) -> str:
    match = _BODY_RE.search(doc or "")
    return match.group(1).strip() if match else (doc or "").strip()


def _is_arabic_doc(doc: str) -> bool:
    head = doc[:400].lower()
    if 'lang="ar"' in head or "lang='ar'" in head or 'dir="rtl"' in head or "dir='rtl'" in head:
        return True
    text = re.sub(r"<[^>]+>", " ", doc or "")
    arabic = len(_AR_RE.findall(text))
    latin = len(re.findall(r"[A-Za-z]", text))
    return arabic > 0 and arabic >= latin * 0.6


def _mobile_css() -> str:
    return (
        "<style>"
        "html,body{margin:0!important;padding:0!important;width:100%!important}"
        "table{border-collapse:collapse}"
        "img{border:0;outline:none;text-decoration:none;max-width:100%;height:auto}"
        ".email-keep-white,.email-keep-white a,.email-keep-white span{color:#ffffff!important;text-decoration:none!important}"
        "@media only screen and (max-width:620px){"
        ".m-wrap{width:100%!important;max-width:100%!important}"
        ".m-pad{padding-left:16px!important;padding-right:16px!important}"
        ".m-shell{padding:12px 8px!important}"
        ".m-h1{font-size:20px!important;line-height:1.35!important}"
        "td{word-wrap:break-word}"
        "}"
        "</style>"
    )


def _prepare_fragment(fragment: str, arabic: bool) -> str:
    html = replace_svg_icons(fragment)
    html = html.replace("white-space:nowrap", "white-space:normal").replace("white-space: nowrap", "white-space:normal")
    # Gmail drops flexbox, so icon wells need a table-safe centering fallback.
    html = _FLEX_CENTER_RE.sub("text-align:center;line-height:38px;", html)
    html = re.sub(
        r'(<table\b[^>]*class="[^"]*m-wrap[^"]*"[^>]*style=")([^"]*)(")',
        lambda m: m.group(1)
        + ("width:100%;max-width:580px;" if "max-width" not in m.group(2) else "")
        + m.group(2)
        + m.group(3),
        html,
        flags=re.I,
    )
    direction = "rtl" if arabic else "ltr"
    align = "right" if arabic else "left"
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="{direction}" '
        f'style="direction:{direction};text-align:{align}">'
        f'<tr><td dir="{direction}" align="{align}" style="direction:{direction};text-align:{align}">'
        f"{html}</td></tr></table>"
    )


_EMAIL_KEEP_RE = re.compile(
    r'(<div\b[^>]*(?:class="[^"]*email-keep-white[^"]*"|border:1px dashed rgba\(255,255,255,0\.45\))[^>]*>)([\s\S]*?)(</div>)',
    re.I,
)
_ADDR_RE = re.compile(r"([A-Za-z0-9._%+\-]+)@([A-Za-z0-9.\-]+\.[A-Za-z]{2,})")


def _keep_approval_email_white(html: str) -> str:
    """Stop mail clients turning the sign-in address blue on the dark approval card."""

    def repl(match: re.Match[str]) -> str:
        open_tag = match.group(1)
        if "email-keep-white" not in open_tag:
            if 'class="' in open_tag:
                open_tag = open_tag.replace('class="', 'class="email-keep-white ', 1)
            else:
                open_tag = open_tag.replace("<div", '<div class="email-keep-white"', 1)
        inner = _ADDR_RE.sub(r"\1&#8203;@&#8203;\2", match.group(2))
        if "color:#ffffff" not in inner.replace(" ", ""):
            inner = (
                '<span style="color:#ffffff!important;text-decoration:none!important">'
                f"{inner}</span>"
            )
        return open_tag + inner + match.group(3)

    return _EMAIL_KEEP_RE.sub(repl, html or "")


def prepare_email_html(html: str) -> str:
    """Return Gmail-safe HTML: PNG icons, one document, Arabic right-to-left, fluid width."""
    raw = _keep_approval_email_white(html or "")
    if MARKER in raw and "<svg" not in raw.lower():
        return raw
    docs = _documents(raw)
    sections = []
    for doc in docs:
        arabic = _is_arabic_doc(doc)
        sections.append(_prepare_fragment(_body_inner(doc), arabic))
    body = "\n".join(sections) if sections else _prepare_fragment(raw, _is_arabic_doc(raw))
    return (
        "<!DOCTYPE html>"
        f"{MARKER}"
        '<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="x-apple-disable-message-reformatting">'
        '<meta name="format-detection" content="telephone=no,email=no,address=no">'
        f"{_mobile_css()}</head>"
        '<body style="margin:0;padding:0;background:#eef4f7;-webkit-text-size-adjust:100%">'
        f"{body}</body></html>"
    )
