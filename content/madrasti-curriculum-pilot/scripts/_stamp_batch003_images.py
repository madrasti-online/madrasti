import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
iq = json.loads((root / "image-queue-batch-003.json").read_text(encoding="utf-8"))
gen = root / "generated" / "batch-003"
gen.mkdir(parents=True, exist_ok=True)
missing = []
for j in iq["jobs"]:
    p = gen / f"{j['id']}.jpg"
    if p.exists():
        j["status"] = "generated"
        j["source"] = "cursor_generated"
        j["copyright_status"] = "generated_internal"
        j["local_path"] = str(p).replace("\\", "/")
        j["alt_text_ar"] = j.get("brief_ar")
    else:
        missing.append(j["id"])
        print("missing", j["id"])
iq["status"] = "generated" if not missing else "partial"
iq["provider"] = "cursor"
(root / "image-queue-batch-003.json").write_text(
    json.dumps(iq, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)

b = json.loads((root / "batches" / "batch-003.json").read_text(encoding="utf-8"))
by = {}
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
(root / "batches" / "batch-003.json").write_text(
    json.dumps(b, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print("queue_generated", sum(1 for j in iq["jobs"] if j["status"] == "generated"), "missing", len(missing))
