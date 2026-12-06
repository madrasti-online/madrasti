import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KIND_TO_TYPE = {
    "multiple_choice", "fill_blank", "word_match", "letter_order", "sentence_order",
    "story_order", "classify", "parsing", "tracing", "read_record", "teacher_review",
}
b = json.loads((ROOT / "batches" / "batch-002.json").read_text(encoding="utf-8"))
acts = b["activities"]
assert len(acts) == 50, len(acts)
kinds = Counter()
unsupported = []
for a in acts:
    qs = a.get("questions") or []
    assert len(qs) == 5, (a["id"], len(qs))
    for q in qs:
        k = q.get("kind")
        kinds[k] += 1
        if k not in KIND_TO_TYPE:
            unsupported.append(f"{a['id']}:{q.get('id')}:{k}")
        if k == "multiple_choice":
            assert q.get("options") and q.get("correct_option_ids"), q.get("id")
        if k in ("sentence_order", "story_order", "letter_order"):
            assert q.get("tokens") and q.get("correct_token_ids"), q.get("id")
        if k == "fill_blank":
            assert q.get("accepted_answers"), q.get("id")
print("OK activities", len(acts), "questions", sum(kinds.values()))
print("kinds", dict(kinds))
print("unsupported", unsupported)
iq = json.loads((ROOT / "image-queue-batch-002.json").read_text(encoding="utf-8"))
print("images", len(iq["jobs"]))
