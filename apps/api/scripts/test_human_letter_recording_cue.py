#!/usr/bin/env python3
"""Regression guards for human letter recording cue dedupe / filter."""
from __future__ import annotations

import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))

import importlib.util


def _load(name: str, rel: str):
    path = API / rel
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod


cue = _load("recording_letter_cue", "app/modules/study/recording_letter_cue.py")
# recorder_routes imports DB stack; load only when available.
try:
    from app.modules.study.recorder_routes import _group_jobs  # noqa: E402
except Exception:  # pragma: no cover - local windows without deps
    _group_jobs = None

dedupe_jobs_by_normalized_text = cue.dedupe_jobs_by_normalized_text
is_letter_or_letter_segment_text = cue.is_letter_or_letter_segment_text
normalize_recording_text = cue.normalize_recording_text
same_recording_text = cue.same_recording_text
should_create_letter_cue_job = cue.should_create_letter_cue_job


def assert_true(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)


def test_keep_distinct_harakat() -> None:
    assert_true(not same_recording_text("بَ", "بُ"), "بَ must stay distinct from بُ")
    assert_true(not same_recording_text("مَ", "مِ"), "مَ must stay distinct from مِ")


def test_nfc_same_script_collapses() -> None:
    # Two compositions of the same vocalized sentence (shadda/fatha order variants)
    a = "فِي التَّقْطِيعِ"
    b = normalize_recording_text("فِي التَّقْطِيعِ")
    assert_true(same_recording_text(a, b), "NFC variants of same script must match")


def test_filter_keeps_letters_drops_words() -> None:
    assert_true(is_letter_or_letter_segment_text("بَ"), "isolated letter")
    assert_true(is_letter_or_letter_segment_text("بَا"), "short syllable")
    assert_true(
        is_letter_or_letter_segment_text("المقطع مثل «بَ» و «بَلْ»"),
        "quoted letter demos",
    )
    assert_true(not is_letter_or_letter_segment_text("بَابٌ"), "full word out")
    assert_true(
        not is_letter_or_letter_segment_text("الْحُرُوفُ ا، د، ذ، ر، ز، و لَا تَتَّصِلُ"),
        "normal sentence without quoted demos out",
    )


def test_no_duplicate_letter_cue_inside_same_lesson() -> None:
    existing = [
        {
            "id": "MAD-AR-0204-CONTENT-AU01",
            "text": "فِي التَّقْطِيعِ الْعَرُوضِيِّ مِثْلُ «بَ» وَ «بَا»",
        }
    ]
    candidate = "فِي التَّقْطِيعِ الْعَرُوضِيِّ مِثْلُ «بَ» وَ «بَا»"
    assert_true(
        not should_create_letter_cue_job(candidate_text=candidate, existing_jobs=existing),
        "must not mint LETTER-CUE when equivalent job exists",
    )


def test_group_jobs_merges_nfc_duplicates() -> None:
    if _group_jobs is None:
        return  # covered on server where FastAPI deps exist
    jobs = [
        {
            "id": "A1",
            "text": "فِي التَّقْطِيعِ مِثْلُ «بَ»",
            "mode": "continuous",
            "activity_id": "MAD-AR-0204",
            "lesson_id": 222,
        },
        {
            "id": "A2",
            "text": "فِي التَّقْطِيعِ مِثْلُ «بَ»",
            "mode": "continuous",
            "activity_id": "MAD-AR-0204",
            "lesson_id": 222,
        },
    ]
    groups = _group_jobs(jobs)
    assert_true(len(groups) == 1, f"expected 1 group, got {len(groups)}")
    assert_true(groups[0]["reuse_count"] == 2, "both member ids must merge")


def test_dedupe_jobs_helper() -> None:
    jobs = [
        {"id": "1", "text": "بَ"},
        {"id": "2", "text": "بَ"},
        {"id": "3", "text": "بُ"},
    ]
    out = dedupe_jobs_by_normalized_text(jobs)
    assert_true(len(out) == 2, "بَ once + بُ once")


def main() -> int:
    tests = [
        test_keep_distinct_harakat,
        test_nfc_same_script_collapses,
        test_filter_keeps_letters_drops_words,
        test_no_duplicate_letter_cue_inside_same_lesson,
        test_group_jobs_merges_nfc_duplicates,
        test_dedupe_jobs_helper,
    ]
    failed = 0
    for fn in tests:
        try:
            fn()
            print({"name": fn.__name__, "ok": True})
        except Exception as e:
            failed += 1
            print({"name": fn.__name__, "ok": False, "error": str(e)})
    print({"failed": failed, "total": len(tests)})
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
