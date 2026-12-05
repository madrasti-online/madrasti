import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(r"C:\Madrasti\apps\api")))

from app.modules.study.curriculum_batch_import import dry_run_report, question_to_payload  # noqa: E402

b = json.loads((ROOT / "batches" / "batch-002.json").read_text(encoding="utf-8"))
r = dry_run_report(b)
print(json.dumps(r, ensure_ascii=False, indent=2))
errs = []
for a in b["activities"]:
    for q in a.get("questions") or []:
        try:
            question_to_payload(q)
        except Exception as e:
            errs.append(f"{a['id']}:{q.get('id')}:{e}")
print("payload_errs", len(errs))
print("\n".join(errs[:30]))
iq = json.loads((ROOT / "image-queue-batch-002.json").read_text(encoding="utf-8"))
print("images", len(iq.get("jobs") or []))
for j in iq.get("jobs") or []:
    print(j["id"], j.get("role"), j.get("aspect_ratio"), (j.get("brief_ar") or "")[:80])
