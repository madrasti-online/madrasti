# Remaining quality fixes — final report

**Date:** 2026-12-04  
**Scope:** Targeted quality pass on structurally accepted library (166 lessons).  
**Not published. Not auto-approved. No production batch. No wholesale rebuild.**

## Defect resolution

| Issue | Result |
|---|---|
| 382 `question_possibly_unrelated` | Investigated. Weak heuristic fixed (corpus + stopwords). **24** remain as advisories: **14** verified FP, **10** need human educational review. Checker still flags genuine mismatches (regression test). |
| 5 `incomplete_sentence` | **0** — L3 terminal periods added; paradigm/forms templates no longer false-positive |
| 2 `template_mismatch` | **0** — assessment allows `reading`; vocabulary allows `comparison`; L15 category corrected to المفردات |
| L60 `story_looks_like_definitions` | **0** — literature prose rewritten into complete sentences; heuristic scoped |
| L5 `missing_correct_answer` | **0** — checker accepts `answer_index`; answer mirrored for engines |
| L1 audio / missing sentence | Restored `رأَوا الأشجارَ العاليةَ والزهورَ الملوّنةَ.` · pages ↔ read_record synced · `تَطِيرُ` · TF Q3 `False` · playback gated on pages + read_record |
| Approvals before publish | Confirmed: API raises without linguistic+educational approvals even when integrity/quality structure passes. Gate never auto-approves. |

## Library metrics after targeted fix

| Metric | Value |
|---|---|
| Lessons | 166 |
| Pages preserved | 204 |
| Activity ID changes | 0 |
| Blocking quality codes | 0 |
| Remaining advisories | `question_possibly_unrelated`×24 (low), `audio_awaiting_rerecord`×2 (info, L1 gated) |

## Generation engine permanently gated

Temporary pipeline previews for **all 13 categories**:

`content/exports/generation_pipeline_previews.html`  
`content/exports/generation_pipeline_previews.json`

Each preview: `pipeline=True`, `gate=True`, `integrity=True`, `approvals_false=True`, complete Arabic sentences, preferred template, flow steps, recording script. **failed=[]**.

## Approvals gate evidence

```
python scripts/test_approvals_publish_gate.py
# ok — published without linguistic/educational approvals is blocked
# generation gate leaves linguistic_approved=educational_approved=False
```

API (`study/__init__.py`): publish requires both approvals **in addition to** quality + referential integrity.

## Regression tests

| Test | Result |
|---|---|
| `test_integrity_regression.py` | 7/7 |
| `test_critical_lesson_repairs.py` | 6/6 |
| `test_content_quality_regression.py` | 6/6 |
| `test_generation_gate_categories.py` | 13/13 |
| `test_unrelated_heuristic.py` | genuine flagged / topical cleared |
| `test_approvals_publish_gate.py` | 3/3 |
| `_verify_flow_coverage.py` | 166/166 |

## Rendering

- Web samples: `http://127.0.0.1:8766/render_samples.html` — L1 restored sentence + `audio_allowed=False`; L60 sentences fixed; all category samples `flow_ok=True`
- Generation previews: `http://127.0.0.1:8766/generation_pipeline_previews.html` — 13/13 green
- Hub: `ReadRecordGame` / `ActivityGames` withhold reference audio when `reference_audio_playback_allowed=false` or `timing_review_required`
- Mobile: library consumes the same lesson API payloads; speaker UI is intended only for approved audio (`StudyLibraryPanel` guidance). No separate mobile lesson player rewrite in this pass.

## Code changes (key)

- `apps/api/app/modules/study/content_quality.py` — corpus heuristic, answer_index, gated audio info, template alts, story/literature scoping
- `apps/api/app/modules/study/arabic_integrity.py` — `strip_diacritics`, `looks_like_paradigm_or_forms`
- `apps/hub/src/components/study/games/ActivityGames.tsx` — gate stale read_record reference audio
- `apps/api/scripts/fix_remaining_quality.py` — targeted L1/L3/L5/L15/L60 patches
- `apps/api/scripts/generate_category_pipeline_previews.py` — category pipeline previews
- Import/publish gates previously wired to integrity remain in force

## Artifacts

- `content/exports/madrasti_lessons_repaired.json` (updated in place, IDs preserved)
- `content/exports/quality_remaining_fix_report.json`
- `content/exports/question_unrelated_classification.json`
- `content/exports/lesson_quality_audit_remaining.json`
- `content/exports/generation_pipeline_previews.{json,html}`
- `content/exports/render_samples.html`
- `docs/QUESTION_UNRELATED_FALSE_POSITIVES.md`
- `docs/CONTENT_QUALITY_REMAINING_FIX_REPORT.md`
