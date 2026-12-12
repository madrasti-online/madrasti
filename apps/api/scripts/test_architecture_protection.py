#!/usr/bin/env python3
"""Automated architecture protection + negative defect regressions.

Does not modify lesson content. Uses MAD-AR baseline snapshot when present.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
ROOT = API.parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack  # noqa: E402

BASELINE_DIR = ROOT / "content" / "baselines" / "mad-ar-reference-2026-12-04"
SNAP = BASELINE_DIR / "mad_ar_lessons_snapshot.json"
FPS = BASELINE_DIR / "fingerprints.json"

s = load_quality_stack(API)
ci = s["content_integrity"]
cq = s["content_quality"]
cp = s["content_pipeline"]
cs = s["content_schemas"]
ai = s["arabic_integrity"]


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


results: list[dict] = []


def check(name: str, fn):
    try:
        fn()
        results.append({"name": name, "ok": True})
    except Exception as e:
        results.append({"name": name, "ok": False, "error": str(e)})
        raise


def test_canonical_arabic_preserves_diacritics_and_newlines():
    raw = "ذَهَبَ.\nرَأَى."
    out = ai.canonical_arabic(raw)
    assert_true("َ" in out or "ذَهَبَ" in out, "diacritics stripped")
    assert_true("\n" in out, "paragraph newline collapsed")
    assert_true(
        ai.URDU_FULL_STOP not in ai.canonical_arabic("كلمة۔"),
        "Urdu full stop not normalized",
    )


def test_ensure_canonical_pages_mirrors():
    lesson = {
        "content": {"pages": [{"id": "p1", "text": "الْكِتَابُ مُفِيدٌ."}]},
        "pages": [{"id": "p1", "text": "STALE"}],
    }
    out = ci.ensure_canonical_pages(lesson)
    assert_true(out["pages"][0]["text"] == "الْكِتَابُ مُفِيدٌ.", "mirror not from content.pages")
    bad = {
        "content": {"pages": [{"id": "p1", "text": "أ."}]},
        "pages": [{"id": "p1", "text": "ب."}],
        "status": "draft",
        "version_status": "draft",
        "current_version": 1,
        "school_distributed": False,
        "activities": [],
    }
    rep = ci.validate_referential_integrity(ci.ensure_canonical_pages({**bad, "pages": bad["pages"]}))
    # After ensure_canonical, pages match — mismatch detector needs divergent top-level
    divergent = {
        **bad,
        "content": {"pages": [{"id": "p1", "text": "أ."}], "flow": []},
        "pages": [{"id": "p1", "text": "ب."}],
    }
    rep2 = ci.validate_referential_integrity(divergent)
    codes = [i.get("code") for i in rep2.get("issues") or []]
    assert_true("pages_content_pages_mismatch" in codes, codes)


def test_audio_timing_punctuation_does_not_block_approval():
    """Alignment may attach ':' or '.' to a word. That must not block approval."""
    lesson = {
        "status": "draft",
        "version_status": "draft",
        "current_version": 1,
        "school_distributed": False,
        "activities": [],
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "text": "هَذِهِ الْحُرُوفُ: ا.",
                    "audio": "/clips/p1.mp3",
                    "word_timings": [
                        {"text": "هَذِهِ", "start": 0.0, "end": 0.3},
                        {"text": "الْحُرُوفُ:", "start": 0.3, "end": 1.0},
                        {"text": "ا.", "start": 1.0, "end": 1.4},
                    ],
                }
            ],
            "flow": [{"kind": "page", "page_id": "p1"}],
        },
    }
    rep = ci.validate_referential_integrity(lesson)
    codes = [i.get("code") for i in rep.get("issues") or []]
    assert_true("audio_timing_script_mismatch" not in codes, codes)
    assert_true(rep["ok"], rep)


def test_reject_flow_missing_page():
    bad = {
        "status": "draft",
        "version_status": "draft",
        "current_version": 1,
        "school_distributed": False,
        "content": {
            "pages": [{"id": "p1", "text": "نص."}],
            "flow": [{"kind": "page", "page_id": "p2"}],
        },
        "activities": [],
    }
    rep = ci.validate_referential_integrity(bad)
    assert_true(not rep["ok"], rep)
    assert_true(any(i["code"] == "flow_missing_page" for i in rep["issues"]), rep["issues"])


def test_reject_comma_split_style_corruption_markers():
    # Known defect pattern: destroyed Arabic comma education / mashed story defs
    lesson = {
        "id": 900001,
        "title": "قصة فاسدة",
        "category": "القصص وفهم المقروء",
        "objectives": "يفهم القصة.",
        "status": "draft",
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "template_id": "reading",
                    "text": "الكلمة: معنى؛ الكلمة: معنى؛ الكلمة: معنى",
                    "text_display": "paragraph",
                }
            ]
        },
        "activities": [],
    }
    # Pass category via check — story_looks_like_definitions for stories
    r = cq.check_lesson(lesson)
    codes = [i.get("code") for i in r.get("issues") or []]
    assert_true("story_looks_like_definitions" in codes, codes)


def test_reject_missing_correct_answer_without_answer_index():
    lesson = {
        "id": 900002,
        "title": "اختبار",
        "category": "النحو والإعراب",
        "objectives": "يميز المبتدأ.",
        "status": "draft",
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "template_id": "nominal",
                    "text": "الجملة الاسمية من مبتدأ وخبر.",
                }
            ]
        },
        "activities": [
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "سؤال",
                "payload": {
                    "questions": [
                        {
                            "prompt": "ما المبتدأ؟",
                            "options": ["أ", "ب"],
                            # no answer / answer_index / correct_option_ids
                        }
                    ]
                },
            }
        ],
    }
    r = cq.check_lesson(lesson)
    codes = [i.get("code") for i in r.get("issues") or []]
    assert_true("missing_correct_answer" in codes, codes)


def test_gate_never_auto_approves():
    g = cp.gate_generated_content(
        title="معاينة حماية",
        pages=[{"id": "p1", "text": "الْكِتَابُ مُفِيدٌ.", "template_id": "nominal"}],
        objectives="يتعرف على الجملة الاسمية.",
        category="النحو والإعراب",
        activities=[
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "س",
                "payload": {
                    "questions": [
                        {
                            "id": "q1",
                            "prompt": "ما المبتدأ؟",
                            "options": [{"id": "a", "text": "الكتاب"}, {"id": "b", "text": "مفيد"}],
                            "correct_option_ids": ["a"],
                        }
                    ]
                },
            }
        ],
    )
    L = g["lesson_with_flow"]
    assert_true(L.get("linguistic_approved") is False, L)
    assert_true(L.get("educational_approved") is False, L)
    assert_true(L.get("status") == "draft", L)
    assert_true(g.get("integrity", {}).get("ok") is True, g.get("integrity"))


def test_published_without_approvals_blocks():
    lesson = {
        "title": "س",
        "category": "النحو والإعراب",
        "objectives": "هدف.",
        "status": "published",
        "linguistic_approved": False,
        "educational_approved": False,
        "content": {"pages": [{"id": "p1", "template_id": "nominal", "text": "الكتاب مفيد."}]},
        "activities": [],
    }
    r = cq.check_lesson(lesson)
    codes = [i.get("code") for i in r.get("issues") or []]
    assert_true("published_without_linguistic" in codes, codes)
    assert_true("published_without_educational" in codes, codes)
    blocked, _ = cq.blocks_publication(r)
    assert_true(blocked, "publication not blocked")


def test_category_templates_locked_set():
    expected = {
        "letters",
        "grammar",
        "morphology",
        "spelling",
        "reading",
        "stories",
        "vocabulary",
        "syntax",
        "writing",
        "rhetoric",
        "literature",
        "listening",
        "assessment",
    }
    assert_true(set(cs.CATEGORY_TEMPLATES.keys()) == expected, set(cs.CATEGORY_TEMPLATES.keys()))


def test_baseline_snapshot_fingerprints_stable():
    assert_true(SNAP.is_file(), f"missing snapshot {SNAP}")
    assert_true(FPS.is_file(), f"missing fingerprints {FPS}")
    data = json.loads(SNAP.read_text(encoding="utf-8"))
    fps = json.loads(FPS.read_text(encoding="utf-8"))
    lessons = data.get("lessons") or []
    assert_true(len(lessons) == data.get("lesson_count"), "count mismatch")
    assert_true(all(str(L.get("external_id") or "").startswith("MAD-AR-") for L in lessons), "non MAD-AR in baseline")
    # Recompute fingerprints — content must match snapshot (no silent rewrite)
    sys.path.insert(0, str(API / "scripts"))
    from export_mad_ar_baseline_snapshot import lesson_fingerprint  # type: ignore

    for L in lessons:
        ext = str(L.get("external_id"))
        assert_true(ext in fps, ext)
        got = lesson_fingerprint(L)
        assert_true(got == fps[ext]["sha256"], f"fingerprint drift {ext}")
        assert_true(fps[ext]["activity_ids"] == [a.get("id") for a in (L.get("activities") or [])], ext)


def test_baseline_sample_integrity_and_canonical():
    data = json.loads(SNAP.read_text(encoding="utf-8"))
    by_ext = {L.get("external_id"): L for L in data["lessons"]}
    # Representative samples across batches
    for ext in ("MAD-AR-0001", "MAD-AR-0027", "MAD-AR-0028", "MAD-AR-0044", "MAD-AR-0150"):
        L = by_ext.get(ext)
        assert_true(L is not None, f"missing {ext}")
        L2 = ci.ensure_canonical_pages(dict(L))
        assert_true(
            json.dumps(L2.get("pages"), ensure_ascii=False, sort_keys=True)
            == json.dumps((L2.get("content") or {}).get("pages"), ensure_ascii=False, sort_keys=True),
            f"canonical mirror fail {ext}",
        )
        rep = ci.validate_referential_integrity(L2)
        # Some legacy drafts may have advisory issues; integrity ok required
        assert_true(rep.get("ok"), f"{ext} integrity {rep.get('issues')}")


def test_sentence_fragments_never_split_on_arabic_comma():
    text = "ذَهَبَ أحمدُ، ورَأَى الحديقةَ. ثُمَّ عادَ."
    frags = ai.sentence_fragments(text)
    assert_true(len(frags) == 2, frags)
    assert_true("،" in frags[0], frags[0])


def test_generation_gate_rejects_definition_mash_story():
    g = cp.gate_generated_content(
        title="قصة فاسدة",
        pages=[
            {
                "id": "p1",
                "template_id": "reading",
                "text": "الكلمة: معنى؛ الكلمة: معنى؛ الكلمة: معنى",
                "text_display": "paragraph",
            }
        ],
        objectives="يفهم القصة.",
        category="القصص وفهم المقروء",
        activities=[],
    )
    assert_true(not g.get("ok"), g.get("errors"))
    blob = " ".join(g.get("errors") or [])
    assert_true("story_looks_like_definitions" in blob, g.get("errors"))


def test_reject_unrelated_chemistry_in_story():
    bad = {
        "id": 900003,
        "title": "رحلة إلى الحديقة",
        "category": "القصص وفهم المقروء",
        "objectives": "يفهم أحداث القصة.",
        "status": "draft",
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "template_id": "reading",
                    "text": "ذهبَ الأطفالُ إلى الحديقةِ في صباحٍ جميلٍ.\nكانتِ الفراشاتُ تَطِيرُ بين الأزهارِ.",
                }
            ]
        },
        "activities": [
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "كيمياء",
                "payload": {
                    "questions": [
                        {
                            "id": "q1",
                            "prompt": "ما رمز عنصر الصوديوم في الجدول الدوري؟",
                            "options": [{"id": "a", "text": "Na"}, {"id": "b", "text": "Fe"}],
                            "correct_option_ids": ["a"],
                        }
                    ]
                },
            }
        ],
    }
    r = cq.check_lesson(bad)
    codes = [i.get("code") for i in r.get("issues") or []]
    assert_true("question_possibly_unrelated" in codes, codes)


def main():
    tests = [
        ("canonical_arabic_preserves", test_canonical_arabic_preserves_diacritics_and_newlines),
        ("ensure_canonical_pages", test_ensure_canonical_pages_mirrors),
        ("audio_timing_punctuation_does_not_block", test_audio_timing_punctuation_does_not_block_approval),
        ("reject_flow_missing_page", test_reject_flow_missing_page),
        ("reject_definition_mash_story", test_reject_comma_split_style_corruption_markers),
        ("reject_missing_correct_answer", test_reject_missing_correct_answer_without_answer_index),
        ("gate_never_auto_approves", test_gate_never_auto_approves),
        ("published_without_approvals_blocks", test_published_without_approvals_blocks),
        ("category_templates_locked_set", test_category_templates_locked_set),
        ("baseline_fingerprints_stable", test_baseline_snapshot_fingerprints_stable),
        ("baseline_sample_integrity", test_baseline_sample_integrity_and_canonical),
        ("reject_unrelated_chemistry", test_reject_unrelated_chemistry_in_story),
        ("no_split_on_arabic_comma", test_sentence_fragments_never_split_on_arabic_comma),
        ("gate_rejects_definition_mash", test_generation_gate_rejects_definition_mash_story),
    ]
    failed = []
    for name, fn in tests:
        try:
            check(name, fn)
            print("PASS", name)
        except Exception as e:
            failed.append({"name": name, "error": str(e)})
            print("FAIL", name, e)
    out = {"ok": not failed, "passed": len(tests) - len(failed), "failed": failed, "total": len(tests)}
    print(json.dumps(out, ensure_ascii=False))
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
