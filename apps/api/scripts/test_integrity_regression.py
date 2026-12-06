#!/usr/bin/env python3
"""Regression: page/flow/activity integrity + critical Arabic fixes."""
from __future__ import annotations

import json
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack

s = load_quality_stack(API)
ci = s["content_integrity"]

REP = Path(r"C:\Madrasti\content\exports\madrasti_lessons_repaired.json")
ORIG = Path(r"C:\Madrasti\content\exports\madrasti_all_lessons_export.json")
rep = {L["id"]: L for L in json.loads(REP.read_text(encoding="utf-8"))["lessons"]}
orig = {L["id"]: L for L in json.loads(ORIG.read_text(encoding="utf-8"))["lessons"]}


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


# 1) No page loss library-wide
lost = []
for i, o in orig.items():
    r = rep[i]
    op = (o.get("content") or {}).get("pages") or []
    rp = (r.get("content") or {}).get("pages") or []
    if len(rp) < len(op):
        lost.append(i)
assert_true(not lost, f"pages lost: {lost}")

# 2) Activity IDs preserved
changed = []
for i, o in orig.items():
    r = rep[i]
    so = [a.get("id") for a in (o.get("activities") or [])]
    sr = [a.get("id") for a in (r.get("activities") or [])]
    if so != sr:
        changed.append((i, so, sr))
assert_true(not changed, f"activity ids changed: {changed[:5]}")

# 3) Focus lessons flow refs
for i in (1, 17, 18, 23, 44):
    r = rep[i]
    report = ci.validate_referential_integrity(r)
    assert_true(report["ok"], f"L{i} integrity {report['issues']}")

# 4) Lesson 1 diacritic + timings cleared
L1 = rep[1]
text = "\n".join(str(p.get("text") or "") for p in (L1.get("content") or {}).get("pages") or [])
assert_true("تَطِيرُ" in text, text)
assert_true("تُطيرُ" not in text, text)
for p in (L1.get("content") or {}).get("pages") or []:
    if p.get("timing_review_required") or p.get("audio_playback_allowed") is False:
        assert_true(not p.get("word_timings"), f"stale timings remain on {p.get('id')}")

# 5) Draft not distributed
for i in (1, 5, 8, 11):
    assert_true(rep[i].get("status") == "draft", i)
    assert_true(not rep[i].get("school_distributed"), i)
    assert_true(rep[i].get("version_status") == "draft", i)

# 6) Pipeline result present for all
none = [i for i, L in rep.items() if (L.get("repair_meta") or {}).get("pipeline_ok") is None]
assert_true(not none, f"pipeline_none {none}")

# 7) Integrity helper catches missing page in flow
bad = {
    "status": "draft",
    "version_status": "draft",
    "current_version": 1,
    "school_distributed": False,
    "content": {
        "pages": [{"id": "p1", "text": "أ"}],
        "flow": [{"kind": "page", "page_id": "p2"}],
    },
    "activities": [],
}
assert_true(not ci.validate_referential_integrity(bad)["ok"], "should fail missing page")

print({"ok": True, "tests": 7, "lessons": len(rep)})
