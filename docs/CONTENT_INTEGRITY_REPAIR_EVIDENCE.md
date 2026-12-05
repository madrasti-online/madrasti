# Integrity-preserving repair — evidence

**Date:** 2026-12-04  
**Not published. Not auto-approved. Not deployed. No `--apply-db`.**

## Defects addressed

| # | Defect | Resolution |
|---|---|---|
| 1–3 | Broken flow / lost pages / L44 page≠flow | Repair never drops pages; `sync_flow_to_content(force_rebuild)` aligns flow to pages+activities. Backup page counts preserved (L1:2, L17:3, L18:3, L23:4, L44:2). |
| 4 | Activity ID set changes | Payloads updated in place; IDs preserved **0** set changes across 166 lessons |
| 5 | Status vs version_status | Both set to `draft` when repaired; library-wide status_issues=0 |
| 6 | draft + school_distributed | Forced `school_distributed=false` when status=draft (L1/5/8/11 included) |
| 7 | تُطيرُ → تَطِيرُ | Known Arabic fix on pages + activity payloads; post-repair scan `تُطيرُ` = False |
| 8 | Stale audio timings | Cleared when script word-count or word-set mismatches; `audio_playback_allowed=false`, `timing_review_required=true` (L1 pages 1–2 cleared) |
| 9 | pipeline_none=16 | Synthetic legacy acts + pipeline for all lessons → pipeline_none=0 |

## Fresh export metrics

| Metric | Value |
|---|---|
| Lessons | 166 |
| Pages lost vs backup | **0** |
| Activity ID set changes | **0** |
| Integrity OK | **166** |
| Pipeline OK | **166** |
| Pipeline none | **0** |
| Draft still distributed | **0** |
| Focus L1/17/18/23/44 pages | 2→2, 3→3, 3→3, 4→4, 2→2 |

L44 note: original backup and source export both contain **2** educational pages (+ activities in flow). Flow rebuilt to reference both page IDs; browser `flow_ok=True`.

## Mandatory referential integrity

`apps/api/app/modules/study/content_integrity.py`

- `validate_referential_integrity` — pages ↔ flow ↔ activities ↔ images ↔ audio timings ↔ status/version
- `sync_flow_to_content` — rebuild/repair navigation so every page remains reachable
- `invalidate_stale_audio` — keep media URL, clear timings on script mismatch (count + token set)
- `preserve_page_media` / `apply_known_arabic_fixes`

Wired into:

- repair export (`scripts/repair_lessons_from_source.py`)
- AI generation gate (`content_pipeline.gate_generated_content` → worker)
- publish/approve gate (`study/__init__.py`)
- curriculum batch import (`curriculum_batch_import.py`)
- seed/manual template import (`seed_pack_import.py`)

## Regression tests

```
python scripts/_verify_flow_coverage.py              # 166/166 integrity ok
python scripts/test_integrity_regression.py          # 7/7
python scripts/test_critical_lesson_repairs.py       # 6/6
python scripts/test_content_quality_regression.py    # 6/6
python scripts/test_generation_gate_categories.py    # 13/13 categories
```

## Browser rendering

- Fixture: `content/exports/render_samples.html`
- Served at `http://127.0.0.1:8766/render_samples.html`
- Live browser check (2026-12-04): representative lessons from **letters, grammar, stories, morphology, spelling, reading, vocabulary, syntax, rhetoric, literature, listening, writing, assessment** — all `flow_ok=True`, pages retained, L1 shows `تَطِيرُ`, `audio_allowed=False` on repaired story pages

## Artifacts

- `content/exports/madrasti_lessons_repaired.json`
- `content/exports/repair_report_integrity_2026-12-04.json`
- `content/exports/backup_pre_repair_2026-12-04_madrasti_all_lessons.json`
- `content/exports/render_samples.html`
- `docs/CONTENT_INTEGRITY_REPAIR_EVIDENCE.md`
