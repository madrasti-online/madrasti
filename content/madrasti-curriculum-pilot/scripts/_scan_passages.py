import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1] / "batches"
for bn in ["batch-001.json", "batch-002.json"]:
    b = json.loads((root / bn).read_text(encoding="utf-8"))
    print("====", bn)
    for a in b["activities"]:
        p = a.get("passage_ar") or ""
        if not str(p).strip():
            continue
        colons = p.count(":") + p.count("：")
        periods = p.count(".")
        nls = p.count("\n")
        words = len(re.findall(r"[\u0600-\u06FF]+", p))
        title = str(a.get("title_ar") or "")[:48]
        print(
            f"{a['id']}|{a.get('category_id')}|colons={colons}|periods={periods}|nl={nls}|words={words}|{title}"
        )
        print(" ", repr(p[:220]))
