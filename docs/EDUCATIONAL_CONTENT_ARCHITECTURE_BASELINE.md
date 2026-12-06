# Educational Content Architecture — Official Baseline

**Status:** Locked reference (stabilization)  
**Date:** 2026-12-04  
**Snapshot:** `content/baselines/mad-ar-reference-2026-12-04/`

This document describes the **implemented** architecture after verified corrections. Future work must remain compatible unless an explicitly approved migration is requested.

---

## 1. Library scope

- Production educational library is **MAD-AR curriculum only** (`external_id` like `MAD-AR-0001` … `MAD-AR-0150`).
- Versioned reference snapshot: **150** MAD-AR lessons (`content/baselines/mad-ar-reference-2026-12-04/`).
- Historical local export `content/exports/madrasti_lessons_repaired.json` may still contain **166** rows (MAD-AR + previously removed non-MAD-AR fixtures). Prefer the MAD-AR baseline for architecture protection.
- Non-MAD-AR seed/demo/lab lessons were removed from production (H5P lab, visual-teaching demo, seed-*, AI temps without MAD-AR).
- Baseline snapshot count is taken from the versioned export under `content/baselines/` (do not invent a count).

---

## 2. Canonical educational source

| Field | Role |
|---|---|
| **`StudyLessonVersion.content_json` → `content.pages`** | **Canonical** student-facing educational pages |
| `content.flow` | Navigation sequence (pages + activities + results) |
| `lesson.pages` / API top-level `pages` | **Mirror only** of `content.pages` |
| `StudyActivity` rows + `payload_json` | Activities; IDs must remain stable for progress |
| `recording_script_ar` / `audio_script` | Must match approved page text; timings invalidate on script change |

**Helpers:** `ensure_canonical_pages`, `validate_referential_integrity` in `apps/api/app/modules/study/content_integrity.py`.

Player/API must not invent a second body store. Mismatch code: `pages_content_pages_mismatch`.

---

## 3. Category schemas and templates

Defined in `apps/api/app/modules/study/content_schemas.py`:

- 13 category ids: letters, grammar, morphology, spelling, reading, stories, vocabulary, syntax, writing, rhetoric, literature, listening, assessment.
- Each category has preferred page template + preferred activity types + required fields.
- Template assignment **adapts template to content** — never silently force-fit incompatible templates.
- Structured generation/import must emit schema shapes; never unstructured blobs that are split afterwards.

Visual page templates include: `letter`, `nominal`, `parsing`, `morphology`, `vocabulary`, `reading`, `spelling`, `comparison`, …

---

## 4. Arabic text integrity

`apps/api/app/modules/study/arabic_integrity.py`:

- `canonical_arabic`: NFC; keep diacritics; keep paragraph newlines; normalize CRLF/NBSP; Urdu full stop → `.`
- **Forbidden:** stripping tashkeel; collapsing paragraphs; splitting on Arabic comma `،` to manufacture sentences.
- Rendering (`WordHighlightNarration`) preserves word separators (punctuation) and line breaks; `text_display=paragraphs` uses `pre-wrap`.

---

## 5. Generation / import / publish pipeline

Mandatory pipeline steps: `content_pipeline.PIPELINE_STEPS` (objectives → category → structured content → schema → linguistic/educational checks → Q&A → template → text integrity → media requirements → **save draft** → **human approval**).

| Stage | Enforcement |
|---|---|
| AI worker | `gate_generated_content` before persist; fail closed |
| Curriculum import | Integrity validation; draft; approvals false |
| Seed import | Integrity validation; draft |
| Publish | `linguistic_approved` + `educational_approved` required; quality `blocks_publication`; referential integrity |

**LLM:** DeepSeek for text planning/content/activities (existing). Do not replace without approval. Image providers remain as configured (Grok/Recraft).

Invalid model output → reject via gate/errors → request correction through pipeline. **No destructive recovery splits.**

---

## 6. Audio / recording

- Human recordings preferred; AI TTS not a substitute for approved curriculum audio.
- Script change → clear `word_timings`, set `timing_review_required`, `audio_playback_allowed=false`.
- read_record reference audio respects `reference_audio_playback_allowed` / review flags.
- Player must not play outdated narration as if approved.

---

## 7. Identifiers and progress

- Never change existing `study_lessons.id` or `study_activities.id` during content updates.
- Never drop pages/activities/media solely to fix formatting.
- Student attempts/progress keyed by lesson/activity IDs must remain valid.

---

## 8. Changes that require explicit approval

Any change to: content architecture, JSON schemas, template registry, generation prompts/pipeline, import transforms, DB content structures, audio sync architecture, validation/publication rules.

---

## 9. Regression entry points

```text
python apps/api/scripts/run_content_protection_suite.py
# or individually:
python apps/api/scripts/test_architecture_protection.py
python apps/api/scripts/test_generation_gate_categories.py
python apps/api/scripts/test_approvals_publish_gate.py
python apps/api/scripts/test_content_quality_regression.py
python apps/api/scripts/test_unrelated_heuristic.py
python apps/api/scripts/test_integrity_regression.py
```

Negative fixtures live inside `test_architecture_protection.py` (known defect patterns must be rejected).
Generation gate uses `blocks_generation` (stricter than publish-only).
