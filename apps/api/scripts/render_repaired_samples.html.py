#!/usr/bin/env python3
"""Build a static RTL HTML fixture from repaired export for browser rendering checks."""
from __future__ import annotations

import html
import json
from pathlib import Path

REP = Path(r"C:\Madrasti\content\exports\madrasti_lessons_repaired.json")
OUT = Path(r"C:\Madrasti\content\exports\render_samples.html")

# one lesson per category preference
WANT = {
    "letters": 17,
    "grammar": 5,
    "stories": 1,
    "morphology": 69,
    "spelling": 148,
    "reading": 44,
    "vocabulary": 8,
    "syntax": 11,
    "rhetoric": 12,
    "literature": 60,
    "listening": 14,
    "writing": 127,
    "assessment": 2,
}

lessons = {L["id"]: L for L in json.loads(REP.read_text(encoding="utf-8"))["lessons"]}
parts = [
    "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'/>",
    "<title>Madrasti repaired render samples</title>",
    "<style>",
    "body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;line-height:2.1;padding:24px;background:#f7f4ef;color:#1a1a1a}",
    "article{margin:0 0 32px;padding:20px;background:#fff;border:1px solid #ddd}",
    "h1{font-size:1.4rem} h2{font-size:1.1rem;color:#444}",
    ".page{margin:12px 0;padding:12px;border-top:1px dashed #ccc}",
    ".defs{font-size:.95rem;color:#333} .meta{font-size:.85rem;color:#666}",
    ".flow{font-size:.85rem;background:#f0f0f0;padding:8px}",
    ".ok{color:#0a7} .bad{color:#a00}",
    ".text{white-space:pre-wrap;font-size:1.15rem}",
    "</style></head><body>",
    "<h1>عينات عرض بعد الإصلاح — تحقق متصفح</h1>",
]

for cat, lid in WANT.items():
    L = lessons.get(lid)
    if not L:
        parts.append(f"<p class='bad'>missing lesson {lid} for {cat}</p>")
        continue
    pages = (L.get("content") or {}).get("pages") or []
    flow = (L.get("content") or {}).get("flow") or []
    flow_pages = [str(s.get("page_id")) for s in flow if isinstance(s, dict) and s.get("kind") == "page"]
    page_ids = [str(p.get("id")) for p in pages if isinstance(p, dict)]
    ok_flow = set(page_ids) <= set(flow_pages) and set(flow_pages) <= set(page_ids)
    parts.append("<article>")
    parts.append(
        f"<h2>{html.escape(cat)} — L{lid} — {html.escape(str(L.get('title') or ''))}</h2>"
    )
    parts.append(
        f"<p class='meta'>status={html.escape(str(L.get('status')))} "
        f"dist={L.get('school_distributed')} pages={len(pages)} "
        f"acts={len(L.get('activities') or [])} "
        f"flow_ok=<span class='{'ok' if ok_flow else 'bad'}'>{ok_flow}</span></p>"
    )
    parts.append(
        "<div class='flow'>flow pages: "
        + html.escape(", ".join(flow_pages))
        + " | page ids: "
        + html.escape(", ".join(page_ids))
        + "</div>"
    )
    for p in pages:
        if not isinstance(p, dict):
            continue
        parts.append("<div class='page'>")
        parts.append(f"<div class='meta'>page {html.escape(str(p.get('id')))} tmpl={html.escape(str(p.get('template_id')))} "
                     f"audio_allowed={p.get('audio_playback_allowed')} align={html.escape(str(p.get('alignment_status')))}</div>")
        parts.append(f"<div class='text'>{html.escape(str(p.get('text') or ''))}</div>")
        defs = p.get("definitions") or []
        if defs:
            parts.append("<ul class='defs'>")
            for d in defs:
                if isinstance(d, dict):
                    parts.append(
                        f"<li><b>{html.escape(str(d.get('label') or ''))}</b>: "
                        f"{html.escape(str(d.get('text') or '')[:200])}</li>"
                    )
            parts.append("</ul>")
        if p.get("image") or p.get("image_url"):
            src = p.get("image") or p.get("image_url")
            parts.append(f"<img src='{html.escape(str(src))}' alt='' style='max-width:280px;max-height:160px'/>")
        parts.append("</div>")
    parts.append("</article>")

parts.append("</body></html>")
OUT.write_text("\n".join(parts), encoding="utf-8")
print({"ok": True, "out": str(OUT), "bytes": OUT.stat().st_size})
