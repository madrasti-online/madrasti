# Educational Content Architecture Protection — Evidence

**Date:** 2026-12-04  
**Mode:** Stabilization only (no redesign, no LLM change, no regeneration, no publish/deploy)

---

## 1. Persistent Cursor project rules

| File | Scope |
|---|---|
| `.cursor/rules/educational-content-architecture.mdc` | `alwaysApply: true` — locked architecture, prohibitions, draft/gate requirements |
| `.cursor/rules/study-content-modules.mdc` | Globs on study modules / content scripts / hub study UI |

These apply to future Agent sessions independently of chat history.

---

## 2. Documented architectural baseline

| Artifact | Path |
|---|---|
| Official baseline | `docs/EDUCATIONAL_CONTENT_ARCHITECTURE_BASELINE.md` |
| Versioned snapshot | `content/baselines/mad-ar-reference-2026-12-04/` |
| Manifest | `content/baselines/mad-ar-reference-2026-12-04/MANIFEST.json` |
| Fingerprints | `content/baselines/mad-ar-reference-2026-12-04/fingerprints.json` |
| Full lesson dump | `content/baselines/mad-ar-reference-2026-12-04/mad_ar_lessons_snapshot.json` |

**Snapshot inventory:** `lesson_count=150`, `MAD-AR-0001` … `MAD-AR-0150`, all `status=draft`, linguistic/educational approvals false in snapshot source.

---

## 3. Canonical content source

Implemented in `apps/api/app/modules/study/content_integrity.py`:

- **Canonical:** `content.pages` (`StudyLessonVersion.content_json`)
- **Mirror:** top-level / `lesson.pages` via `ensure_canonical_pages`
- Drift code: `pages_content_pages_mismatch`
- API serialization marks `canonical_pages_source = "content.pages"`

No second educational body store was introduced.

---

## 4. Implemented regression protections (code, not docs-only)

| Mechanism | Location | Behavior |
|---|---|---|
| Generation gate | `content_pipeline.gate_generated_content` + worker | Fail closed before persist; draft; approvals false |
| Stricter generation blockers | `content_quality.blocks_generation` / `mandatory_codes_for_generation` | Rejects known defects incl. `story_looks_like_definitions`, integrity flow codes, template mismatch |
| Publish gate | study `__init__` publish path | Requires linguistic + educational approvals + quality + integrity |
| Import gates | `curriculum_batch_import`, `seed_pack_import` | Integrity validation; draft; approvals false |
| Arabic integrity | `arabic_integrity.canonical_arabic` / `sentence_fragments` | Keeps diacritics/newlines; never splits on `،` |
| Category schemas | `content_schemas.CATEGORY_TEMPLATES` (13) | Locked set asserted in tests |
| Suite runner | `apps/api/scripts/run_content_protection_suite.py` | Runs all protection scripts |

---

## 5. Automated tests — results (this session)

Command:

```text
python apps/api/scripts/run_content_protection_suite.py
```

| Script | Result |
|---|---|
| `test_architecture_protection.py` | **PASS** 13/13 |
| `test_generation_gate_categories.py` | **PASS** 13 categories |
| `test_approvals_publish_gate.py` | **PASS** |
| `test_content_quality_regression.py` | **PASS** |
| `test_unrelated_heuristic.py` | **PASS** |
| `test_integrity_regression.py` | **PASS** (historical 166-row export fixture) |
| Suite summary | **ALL_PASSED 6** |

### Architecture protection cases (includes negatives)

Positive / lock:

- `canonical_arabic_preserves` (diacritics + newlines)
- `ensure_canonical_pages`
- `gate_never_auto_approves`
- `category_templates_locked_set`
- `baseline_fingerprints_stable`
- `baseline_sample_integrity` (MAD-AR-0001, 0027, 0028, 0044, 0150)

Negative / reject known defects:

- `reject_flow_missing_page`
- `reject_definition_mash_story` → `story_looks_like_definitions`
- `gate_rejects_definition_mash` → generation gate `ok=false`
- `reject_missing_correct_answer`
- `published_without_approvals_blocks`
- `reject_unrelated_chemistry`
- `no_split_on_arabic_comma`

---

## 6. Existing lessons unchanged by this task

This stabilization task:

- Did **not** regenerate lessons
- Did **not** rewrite page text / templates / media
- Did **not** change IDs or approval statuses
- Did **not** publish or deploy

Evidence of snapshot integrity: `baseline_fingerprints_stable` recomputes SHA-256 over pages/flow/activity IDs/status/approvals and matches `fingerprints.json`.

Source for snapshot: `content/exports/madrasti_lessons_repaired.json` (MAD-AR subset only).

---

## 7. Remaining limitations

1. **Production live DB compare:** SSH to the Madrasti host was not available from this workstation in this session (`madrasti` host unresolved; `madrasti.online:22` timed out). Live prod inventory was therefore not re-queried here. Local baseline + fingerprint lock still protect against silent local rewrites.
2. **No GitHub Actions workflow** in-repo for these scripts yet — enforcement is Cursor rules + runnable suite + runtime gates on generate/import/publish.
3. **Historical “166” vs live MAD-AR “150”:** protection baseline is the 150 MAD-AR snapshot. The 166-row repaired export remains a historical fixture for older integrity tests; do not treat non-MAD-AR rows as the library of record.
4. Advisory codes (e.g. some `question_possibly_unrelated`) remain low-severity heuristics and do not alone block generation unless elevated.

---

## 8. Operator commands

```text
# Create / refresh snapshot from an export (does not mutate lessons)
python apps/api/scripts/export_mad_ar_baseline_snapshot.py

# Full protection suite
python apps/api/scripts/run_content_protection_suite.py
```
