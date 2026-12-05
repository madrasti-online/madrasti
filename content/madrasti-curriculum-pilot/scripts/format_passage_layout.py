"""Smart passage layout: fact/step cards → lines; stories/paragraphs untouched.

Writes `text_display` per activity:
  - paragraph  — narrative / continuous reading (default)
  - fact_lines — label:value cards (اسم / عمر / …)
  - step_lines — instructions / notices (one sentence per line)
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BATCHES = [
    ROOT / "batches" / "batch-001.json",
    ROOT / "batches" / "batch-002.json",
    ROOT / "batches" / "batch-003.json",
]

FACT_HINTS = (
    "بطاقة",
    "تعريف",
    "استمارة",
    "بطاقة تعريف",
)
STEP_HINTS = (
    "تعليمات",
    "إعلان",
    "قواعد",
    "لعبة",
)
STORY_CATS = {"stories"}
# reading that is clearly narrative comprehension
NARRATIVE_READING_HINTS = (
    "قصة",
    "سبب",
    "نتيجة",
    "فكرة",
    "حجة",
    "نقد",
    "مكتبة",
    "أسرة",
    "جمل عن",
)


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def classify(act: dict) -> str:
    cat = str(act.get("category_id") or "")
    title = str(act.get("title_ar") or "")
    unit = str(act.get("unit_ar") or "")
    passage = str(act.get("passage_ar") or "")
    blob = f"{title} {unit}"
    if cat in STORY_CATS:
        return "paragraph"
    if any(h in blob for h in FACT_HINTS) or passage.count(":") >= 3:
        return "fact_lines"
    if any(h in blob for h in STEP_HINTS):
        return "step_lines"
    if cat == "literature" and ("مقطع" in passage or passage.count("\n") >= 1):
        return "step_lines"
    if any(h in blob for h in NARRATIVE_READING_HINTS):
        return "paragraph"
    # Default: if dense colon fields → fact; else paragraph
    if passage.count(":") >= 2 and len(re.findall(r"[\u0600-\u06FF]+", passage)) <= 40:
        return "fact_lines"
    return "paragraph"


def split_sentences(text: str) -> list[str]:
    # Split on Arabic/Latin sentence enders, keep content
    parts = re.split(r"(?<=[\.\!\؟\?])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def format_fact_lines(text: str) -> str:
    """Turn 'الِاسْمُ: … . الْعُمْرُ: … .' into one field per line."""
    t = text.replace("\r\n", "\n").strip()
    if "\n" in t and t.count(":") >= 2:
        # Already lined; normalize blank lines
        return "\n".join(ln.strip() for ln in t.split("\n") if ln.strip())
    # Split after sentence end that precedes a new LABEL:
    # Pattern: period/space then Arabic word(s) then colon
    chunks = re.split(r"(?<=[\.])\s+(?=[\u0600-\u06FF].*:)", t)
    if len(chunks) >= 2:
        return "\n".join(c.strip() for c in chunks if c.strip())
    # Fallback: split on '. ' 
    return "\n".join(split_sentences(t))


def format_step_lines(text: str) -> str:
    t = text.replace("\r\n", "\n").strip()
    if "\n" in t and t.count("\n") >= 1:
        return "\n".join(ln.strip() for ln in t.split("\n") if ln.strip())
    # Keep leading "TITLE:" on its own line if present
    m = re.match(r"^([^:\n]{1,40}:)\s*(.+)$", t, flags=re.S)
    if m and m.group(2).count(".") >= 1:
        title = m.group(1).strip()
        rest = m.group(2).strip()
        body = split_sentences(rest)
        return "\n".join([title, *body])
    return "\n".join(split_sentences(t))


def format_passage(act: dict, layout: str) -> str:
    raw = str(act.get("passage_ar") or "")
    if not raw.strip():
        return raw
    if layout == "fact_lines":
        return format_fact_lines(raw)
    if layout == "step_lines":
        return format_step_lines(raw)
    # paragraph: collapse accidental multi-newlines to spaces, keep single paragraph
    return _norm(raw.replace("\n", " "))


def process_batch(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    report = {"file": str(path), "changed": [], "unchanged": []}
    for act in data.get("activities") or []:
        if not str(act.get("passage_ar") or "").strip():
            act.pop("text_display", None)
            continue
        layout = classify(act)
        before = act["passage_ar"]
        after = format_passage(act, layout)
        act["text_display"] = layout
        act["passage_ar"] = after
        if before != after or act.get("text_display") != layout:
            report["changed"].append(
                {
                    "id": act["id"],
                    "layout": layout,
                    "before": before[:120],
                    "after": after[:120],
                }
            )
        else:
            report["unchanged"].append({"id": act["id"], "layout": layout})
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> None:
    all_reports = []
    for p in BATCHES:
        if p.is_file():
            all_reports.append(process_batch(p))
    out = ROOT / "generated" / "passage_layout_report.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(all_reports, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for r in all_reports:
        print(r["file"])
        print("  changed", len(r["changed"]), "unchanged", len(r["unchanged"]))
        for c in r["changed"]:
            print(" ", c["id"], c["layout"])
            print("   →", repr(c["after"]))


if __name__ == "__main__":
    main()
