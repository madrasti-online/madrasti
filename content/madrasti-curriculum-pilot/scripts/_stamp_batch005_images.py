#!/usr/bin/env python3
from __future__ import annotations

import json
import shutil
from pathlib import Path

root = Path(__file__).resolve().parents[1]
assets = Path(r"C:\Users\qusay\.grok\agent-host-daemon\projects\C-Madrasti\assets")
gen = root / "generated" / "batch-005"
gen.mkdir(parents=True, exist_ok=True)
iq_path = root / "image-queue-batch-005.json"
iq = json.loads(iq_path.read_text(encoding="utf-8"))
missing = []
copied = 0
for j in iq["jobs"]:
    jid = j["id"]
    src = assets / f"{jid}.jpg"
    dst = gen / f"{jid}.jpg"
    if not src.is_file():
        missing.append(jid)
        continue
    shutil.copy2(src, dst)
    j["status"] = "generated"
    j["source"] = "cursor_generated"
    j["copyright_status"] = "generated_internal"
    j["local_path"] = str(dst).replace("\\", "/")
    j["alt_text_ar"] = j.get("brief_ar")
    copied += 1
iq["status"] = "generated" if not missing else "partial"
iq["provider"] = "cursor"
iq_path.write_text(json.dumps(iq, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

b = json.loads((root / "batches" / "batch-005.json").read_text(encoding="utf-8"))
by: dict[str, list] = {}
for j in iq["jobs"]:
    by.setdefault(j["activity_id"], []).append(j)
for a in b["activities"]:
    jobs = by.get(a["id"]) or a.get("image_jobs") or []
    refreshed = []
    for j in jobs:
        jj = dict(j)
        local = gen / f"{jj['id']}.jpg"
        if local.exists():
            jj["status"] = "generated"
            jj["source"] = "cursor_generated"
            jj["copyright_status"] = "generated_internal"
            jj["local_path"] = str(local).replace("\\", "/")
        refreshed.append(jj)
    a["image_jobs"] = refreshed
(root / "batches" / "batch-005.json").write_text(
    json.dumps(b, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print(
    json.dumps(
        {"copied": copied, "missing": missing, "queue_status": iq["status"]},
        ensure_ascii=False,
    )
)
