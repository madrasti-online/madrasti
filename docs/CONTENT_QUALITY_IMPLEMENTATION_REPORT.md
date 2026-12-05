# Madrasti — Educational Content & Generation Engine Fix

**Date:** 2026-12-04  
**Scope:** Local implementation + offline audit/repair. **Not deployed. Not published.**

## Evidence summary

| Metric | Value |
|---|---|
| Lessons audited | **166** |
| Backup export | `content/exports/backup_pre_repair_2026-12-04_madrasti_all_lessons.json` |
| Pre-repair blocking (high/critical) | **39** |
| Post-repair blocking (high/critical) | **10** (mostly literature missing `passage_ar`) |
| Clean after repair | **156 / 166** |
| Lessons changed in repaired draft export | **157** |
| Requiring human educational review | **157** (all changed drafts; none auto-approved) |
| Regression tests | **6/6 passed** (`scripts/test_content_quality_regression.py`) |
| Auto-published | **0** |
| Production DB modified | **No** |

### Remaining blockers (need human authorship / approval)

| Code | Count | Notes |
|---|---|---|
| `missing_passage` / `missing_required_field` | 8 | Mostly **literature** activities without `passage_ar` in source |
| `published_without_linguistic` / `educational` | 2 | Legacy published demo lessons |
| `missing_correct_answer` | 1 | One MCQ activity |

Advisory / non-blocking: `question_possibly_unrelated` (heuristic), `incomplete_sentence` (medium).

## Root causes identified

1. **Unstructured → post-split pipeline** — generation and import produced dense Arabic blobs; `student_text.split_explanation` / comma splits tried to invent structure afterwards, corrupting stories and definitions.
2. **Template force-fit** — pages coerced into vocabulary/reading shapes without category-aware schemas.
3. **Search normalization leaking into educational text** — risk of diacritic/punctuation loss when reuse keys / aligners were confused with display text.
4. **Urdu full stop `۔`** and mashed multi-sentence stories without line breaks.
5. **Quiz spoilers** — correct answers shown as hero text.
6. **Metadata leaks** — image briefs / reviewer notes visible to students.
7. **Audio UI** — play button could appear without approved recording / complete alignment.
8. **No centralized quality gate** on import, generation persist, or publish.

## Implemented corrections

### Text integrity
- `apps/api/app/modules/study/arabic_integrity.py` — canonical Arabic (NFC, keep diacritics/punctuation/newlines), script SHA-256, metadata scrub, no comma-based sentence splits.

### Category schemas + mandatory pipeline
- `apps/api/app/modules/study/content_schemas.py` — schemas for all 13 curriculum categories; preferred templates; open-ended rubric support; generation JSON hint forbidding post-hoc splitting.
- `apps/api/app/modules/study/content_pipeline.py` — 12-step pipeline (objectives → structured content → schema → linguistic/educational hooks → Q&A → template → integrity → media → draft → human approval). Never silently truncates.

### Quality checker
- `apps/api/app/modules/study/content_quality.py` — deterministic issue detection with severity, original/suggested, advisory AI hook (never “guaranteed”).
- Model `StudyContentIssue` + `migrate_lite` table `study_content_issues`.
- API: `POST /quality/scan`, `GET /quality/issues`, `POST /quality/issues/{id}/review`, `POST /quality/check-lesson/{id}`.
- Publish/approve gate runs `blocks_publication`.
- Import runs `run_pipeline_on_activity` and attaches pipeline meta; skips high/critical schema failures.
- Generation worker calls `gate_generated_content` before persist.
- Hub **الجودة والمراجعة** panel (`StudioQuality`) with filters, approve/reject, Guide drawer, duplicate check secondary panel.

### Generation prompts
- `generation.py` `content_system_prompt` uses `generation_json_schema_hint(category_id)` — structured `sections` / `story_pages`, Arabic punctuation only, no Urdu `۔`.

### Audio / sync
- `WordHighlightNarration` hides controls when `audioApproved === false` or no URL; highlighting only when alignment is `aligned`/`review`.
- `VisualTeachingPage` passes approval from `audio_status` / `audio_approved` (preserves legacy aligned recordings).
- Repair sets `recording_script_ar` from approved page text (canonical).

### Offline repair (draft only)
- `scripts/audit_all_lessons_quality.py`
- `scripts/repair_lessons_from_source.py` — rebuilds from curriculum batch source via pipeline; multi-scene stories; **does not publish**; optional `--apply-db` creates **new draft versions** only.
- Outputs:
  - `content/exports/madrasti_lessons_repaired.json`
  - `content/exports/repair_report_2026-12-04.json`
  - `content/exports/lesson_quality_audit_2026-12-04.json`
  - `content/exports/lesson_quality_audit_repaired_2026-12-04.json`

### Regression tests
- `scripts/test_content_quality_regression.py` — **6/6 passed** (integrity, no comma-split, story formatting, pipeline, metadata block, category templates).

## Before / after examples (source-backed)

### Stories — MAD-AR-0027 رحلة إلى الحديقة
- **Before:** single mashed teaching page risk; instruction/objectives inconsistent across pages.
- **After:** 5 scene pages, instruction+هدف on page 0 only, `template_id=reading`, one sentence/scene, recording script = canonical page text.

### Grammar / letters / reading / rhetoric / vocabulary
- Templates remapped via `preferred_template(category_id)`.
- Terminal Arabic full stop normalized; Urdu stop scrubbed.
- Definitions/instructions rebuilt from authored `instruction_ar` / `explanation_ar` / `objectives_ar`.

## Category verification (post-repair blocking)

| Category | Count | Blocking |
|---|---|---|
| stories | 15 | 0 |
| reading | 12 | 0 |
| vocabulary | 12 | 0 |
| letters | 17 | 0 |
| grammar | 18 | 1 |
| morphology | 13 | 0 |
| spelling | 13 | 0 |
| syntax | 11 | 0 |
| writing | 11 | 0 |
| rhetoric | 12 | 0 |
| listening | 13 | 0 |
| assessment | 10 | 1 |
| literature | 9 | **8** (missing passage in source — human rewrite required) |

## What was deliberately NOT done

- No production deploy.
- No automatic publication of repaired lessons.
- No AI Arabic TTS voices introduced.
- No generation of the remaining 800-activity catalog.
- No DB `--apply-db` run (draft version writes available when you request it).

## How to continue (when you approve)

```bash
# Re-audit
cd apps/api && PYTHONPATH=. python scripts/audit_all_lessons_quality.py \
  --export ../../content/exports/madrasti_lessons_repaired.json \
  --out ../../content/exports/audit_latest.json

# Apply as NEW draft versions only (still not published)
PYTHONPATH=. python scripts/repair_lessons_from_source.py \
  --export ../../content/exports/madrasti_all_lessons_export.json \
  --out ../../content/exports/madrasti_lessons_repaired.json \
  --report ../../content/exports/repair_report.json \
  --apply-db
```

Then use Studio → الجودة والمراجعة → فحص كامل, human linguistic + educational approvals, then publish gates.

## Remaining limitations

- Literature (8) needs authored `passage_ar` / poem body — cannot invent curriculum text.
- `question_possibly_unrelated` is a weak lexical heuristic (advisory).
- Full AI linguistic review is advisory only — human reviewers remain the source of truth.
- Mobile rendering not re-screenshot in this pass; player CSS already uses generous Arabic line-height for diacritics (`study-player.css`).
- Screenshots of live player require a running hub session after draft apply.
