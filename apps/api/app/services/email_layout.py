"""Branded, responsive HTML email layout.

Table-based markup with inline styles so it renders in Gmail, Outlook, Apple Mail and
mobile clients. Supports English (LTR) and Arabic (RTL) sections in one message.
"""

from __future__ import annotations

import html as _html
import re
from dataclasses import dataclass, field

BRAND = "#0f8594"
BRAND_DARK = "#0b6874"
BRAND_SOFT = "#e7f4f6"
INK = "#1f2937"
MUTED = "#6b7280"
PAGE_BG = "#eef3f5"
LOGO_WHITE_URL = "https://madrasti.online/madrasti-logo-white.png?v=2"
SITE_URL = "https://madrasti.online"
LAYOUT_MARKER = "<!-- madrasti-layout:v2 -->"
# Prefix for a paragraph of user-written text whose direction the client should detect.
AUTO_DIR = "<!--auto-->"

_FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
_FONT_AR = "Tahoma,'Segoe UI','Geeza Pro','Noto Sans Arabic',Arial,sans-serif"

_URL_RE = re.compile(r"(https?://[^\s<>\"']+)")
_BOLD_RE = re.compile(r"\*\*(.+?)\*\*")
_AR_RE = re.compile(r"[\u0600-\u06FF]")
_LATIN_RE = re.compile(r"[A-Za-z]")


def esc(value: object) -> str:
    return _html.escape("" if value is None else str(value), quote=True)


def is_arabic(text: str) -> bool:
    ar = len(_AR_RE.findall(text or ""))
    latin = len(_LATIN_RE.findall(text or ""))
    return ar > 0 and ar >= latin * 0.6


def _linkify(escaped: str) -> str:
    def repl(m: re.Match[str]) -> str:
        url = m.group(1).rstrip(".,);")
        tail = m.group(1)[len(url):]
        return (
            f'<a href="{url}" style="color:{BRAND};text-decoration:underline;word-break:break-all">{url}</a>{tail}'
        )

    return _URL_RE.sub(repl, escaped)


def inline_markup(escaped: str) -> str:
    """Apply **bold**, auto-links and line breaks to already-escaped text."""
    out = _BOLD_RE.sub(r"<strong>\1</strong>", escaped)
    out = _linkify(out)
    return out.replace("\n", "<br>")


def text_to_paragraphs(text: str) -> list[str]:
    parts = re.split(r"\n\s*\n", (text or "").strip())
    return [inline_markup(esc(p.strip())) for p in parts if p.strip()]


@dataclass
class Section:
    dir: str = "ltr"
    heading: str = ""
    paragraphs: list[str] = field(default_factory=list)
    facts: list[tuple[str, str]] = field(default_factory=list)
    code: str = ""
    code_label: str = ""
    image_url: str = ""
    image_alt: str = ""
    button_label: str = ""
    button_url: str = ""
    link_hint: str = ""
    note: str = ""


def _font(direction: str) -> str:
    return _FONT_AR if direction == "rtl" else _FONT


def _facts_html(facts: list[tuple[str, str]], direction: str) -> str:
    align = "right" if direction == "rtl" else "left"
    other = "left" if direction == "rtl" else "right"
    rows = []
    for i, (label, value) in enumerate(facts):
        border = "" if i == len(facts) - 1 else "border-bottom:1px solid #dbe9ec;"
        rows.append(
            f'<tr><td style="padding:10px 14px;{border}font-size:13px;color:{MUTED};text-align:{align};'
            f'white-space:nowrap;vertical-align:top">{label}</td>'
            f'<td style="padding:10px 14px;{border}font-size:14px;color:{INK};font-weight:600;'
            f'text-align:{other};vertical-align:top">{value}</td></tr>'
        )
    return (
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" '
        f'style="margin:6px 0 18px;background:{BRAND_SOFT};border-radius:12px;border-collapse:separate">'
        + "".join(rows)
        + "</table>"
    )


def _button_html(label: str, url: str, direction: str) -> str:
    align = "right" if direction == "rtl" else "left"
    return (
        f'<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="{align}" '
        'style="margin:8px 0 18px"><tr>'
        f'<td style="border-radius:10px;background:{BRAND}" bgcolor="{BRAND}">'
        f'<a href="{url}" target="_blank" style="display:inline-block;padding:13px 28px;font-family:{_font(direction)};'
        'font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">'
        f"{label}</a></td></tr></table>"
        '<div style="clear:both;line-height:0;font-size:0">&nbsp;</div>'
    )


def render_section(s: Section) -> str:
    d = "rtl" if s.dir == "rtl" else "ltr"
    align = "right" if d == "rtl" else "left"
    bits: list[str] = [
        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" dir="{d}" '
        f'style="direction:{d};text-align:{align}"><tr><td dir="{d}" '
        f'style="direction:{d};text-align:{align};font-family:{_font(d)};color:{INK}">'
    ]
    if s.heading:
        bits.append(
            f'<h1 style="margin:0 0 16px;font-size:22px;line-height:1.35;color:{BRAND_DARK};font-weight:700">'
            f"{s.heading}</h1>"
        )
    for p in s.paragraphs:
        if p.startswith(AUTO_DIR):
            bits.append(
                f'<p dir="auto" style="margin:0 0 14px;font-size:15px;line-height:1.7;text-align:start">'
                f"{p[len(AUTO_DIR):]}</p>"
            )
        else:
            bits.append(f'<p style="margin:0 0 14px;font-size:15px;line-height:1.7">{p}</p>')
    if s.code:
        label = (
            f'<div style="font-size:12px;color:{MUTED};margin-bottom:6px">{s.code_label}</div>' if s.code_label else ""
        )
        bits.append(
            f'<div style="margin:4px 0 18px;padding:14px 16px;border:2px dashed {BRAND};border-radius:12px;text-align:center">'
            f'{label}<div style="font-family:Consolas,Menlo,monospace;font-size:24px;letter-spacing:4px;'
            f'font-weight:700;color:{BRAND_DARK}" dir="ltr">{s.code}</div></div>'
        )
    if s.facts:
        bits.append(_facts_html(s.facts, d))
    if s.image_url:
        bits.append(
            f'<p style="margin:4px 0 18px;text-align:center"><img src="{s.image_url}" alt="{s.image_alt}" width="200" '
            'style="width:200px;max-width:100%;height:auto;border:0;border-radius:8px" /></p>'
        )
    if s.button_label and s.button_url:
        bits.append(_button_html(s.button_label, s.button_url, d))
        if s.link_hint:
            bits.append(
                f'<p style="margin:0 0 14px;font-size:12px;line-height:1.6;color:{MUTED}">{s.link_hint}<br>'
                f'<a href="{s.button_url}" style="color:{BRAND};word-break:break-all" dir="ltr">{s.button_url}</a></p>'
            )
    if s.note:
        bits.append(f'<p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:{MUTED}">{s.note}</p>')
    bits.append("</td></tr></table>")
    return "".join(bits)


def render_email(
    *,
    sections: list[Section],
    title: str = "Madrasti",
    preheader: str = "",
    footer_lines: list[str] | None = None,
) -> str:
    divider = (
        '<tr><td style="padding:4px 32px"><div style="border-top:1px solid #e5edf0;height:1px;line-height:1px">&nbsp;</div></td></tr>'
    )
    body_rows = divider.join(
        f'<tr><td class="m-pad" style="padding:28px 32px">{render_section(s)}</td></tr>' for s in sections
    )
    footer = footer_lines or [
        "Madrasti — Quran &amp; Arabic schools, tutors and families",
        "مدرستي — منصة مدارس القرآن واللغة العربية والمعلمين والعائلات",
    ]
    footer_html = "".join(
        f'<p style="margin:0 0 6px;font-size:12px;line-height:1.6;color:{MUTED}"'
        + (' dir="rtl"' if is_arabic(line) else "")
        + f">{line}</p>"
        for line in footer
    )
    pre = esc(preheader)[:180]
    return (
        "<!DOCTYPE html>"
        f"{LAYOUT_MARKER}"
        '<html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="x-apple-disable-message-reformatting">'
        f"<title>{esc(title)}</title>"
        "<style>"
        "@media only screen and (max-width:620px){.m-wrap{width:100%!important}.m-pad{padding:22px 18px!important}}"
        "a{color:" + BRAND + "}"
        "</style></head>"
        f'<body style="margin:0;padding:0;background:{PAGE_BG};-webkit-text-size-adjust:100%">'
        f'<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">{pre}</div>'
        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:{PAGE_BG}">'
        '<tr><td align="center" style="padding:28px 12px">'
        '<table role="presentation" class="m-wrap" width="100%" cellspacing="0" cellpadding="0" border="0" '
        'style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;'
        'box-shadow:0 6px 24px rgba(15,133,148,0.10)">'
        f'<tr><td align="center" bgcolor="{BRAND}" style="background:{BRAND};'
        f'background-image:linear-gradient(135deg,{BRAND} 0%,{BRAND_DARK} 100%);padding:22px 24px">'
        f'<a href="{SITE_URL}" target="_blank" style="text-decoration:none">'
        f'<img src="{LOGO_WHITE_URL}" alt="Madrasti" width="150" '
        f'style="display:block;width:150px;max-width:150px;height:auto;border:0;color:#ffffff;font-family:{_FONT};'
        'font-size:22px;font-weight:700" /></a></td></tr>'
        f"{body_rows}"
        f'<tr><td style="padding:18px 32px 24px;background:#f8fbfc;border-top:1px solid #e5edf0;text-align:center">'
        f"{footer_html}"
        f'<p style="margin:8px 0 0;font-size:12px"><a href="{SITE_URL}" style="color:{BRAND};text-decoration:none;'
        'font-weight:600">madrasti.online</a></p>'
        "</td></tr></table>"
        "</td></tr></table></body></html>"
    )


def _strip_tags(fragment: str) -> str:
    text = re.sub(r"(?i)<br\s*/?>", "\n", fragment)
    text = re.sub(r"(?i)</p>|</div>|</h\d>|</tr>", "\n", text)
    text = re.sub(r"(?i)<a [^>]*href=\"([^\"]+)\"[^>]*>(.*?)</a>", r"\2 (\1)", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = _html.unescape(text)
    text = re.sub(r"[ \t]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def render_text(sections: list[Section]) -> str:
    """Plain-text alternative for the same sections."""
    out: list[str] = []
    for s in sections:
        chunk: list[str] = []
        if s.heading:
            chunk.append(_strip_tags(s.heading))
            chunk.append("")
        for p in s.paragraphs:
            chunk.append(_strip_tags(p))
            chunk.append("")
        if s.code:
            chunk.append(f"{_strip_tags(s.code_label) + ': ' if s.code_label else ''}{_strip_tags(s.code)}")
            chunk.append("")
        for label, value in s.facts:
            chunk.append(f"{_strip_tags(label)}: {_strip_tags(value)}")
        if s.facts:
            chunk.append("")
        if s.button_label and s.button_url:
            chunk.append(f"{_strip_tags(s.button_label)}: {s.button_url}")
            chunk.append("")
        if s.note:
            chunk.append(_strip_tags(s.note))
            chunk.append("")
        out.append("\n".join(chunk).strip())
    return ("\n\n----------\n\n".join(x for x in out if x) + "\n\n— Madrasti · madrasti.online\n").strip() + "\n"


def wrap_plain_text(subject: str, body: str) -> tuple[str, str]:
    """Turn a legacy plain-text body into the branded layout. Returns (html, text)."""
    body = (body or "").strip()
    lines = body.splitlines()
    # Drop a trailing "— Madrasti" style signature; the layout has its own footer.
    while lines and (not lines[-1].strip() or lines[-1].strip() in ("— Madrasti", "-- Madrasti", "Madrasti team")):
        lines.pop()
    cleaned = "\n".join(lines)
    section = Section(
        dir="rtl" if is_arabic(cleaned) else "ltr",
        heading=esc(subject),
        paragraphs=text_to_paragraphs(cleaned),
    )
    return render_email(sections=[section], title=subject, preheader=cleaned[:140]), body + "\n"


def wrap_html_fragment(subject: str, fragment: str) -> str:
    """Put an HTML fragment (e.g. an admin-written template body) inside the branded layout."""
    marker = "%%MADRASTI_BODY%%"
    plain = _strip_tags(fragment)
    d = "rtl" if is_arabic(plain) else "ltr"
    shell = render_email(sections=[Section(dir=d, paragraphs=[marker])], title=subject, preheader=plain[:140])
    start = shell.index(f'<div dir="{d}"')
    end = shell.index("</div>", shell.index(marker)) + len("</div>")
    inner = (
        f'<div dir="{d}" style="direction:{d};font-family:{_font(d)};color:{INK};font-size:15px;line-height:1.7">'
        f"{fragment}</div>"
    )
    return shell[:start] + inner + shell[end:]


def html_to_text(html: str) -> str:
    return _strip_tags(re.sub(r"(?is)<(head|style|title)[^>]*>.*?</\1>", "", html))
