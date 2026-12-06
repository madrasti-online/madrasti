# Arabic Library Run 05 — Evidence Report

**Date:** 2026-12-04  
**Scope:** Curriculum Pilot **batch-005 only** (`MAD-AR-0201` → `MAD-AR-0250`).  
**Illustrations:** 28 Cursor 2D cartoon images (no Recraft, no Arabic AI TTS).  
**Server apply:** drafts on `/www/madrasti` — **not published**, **not school_distributed**, approvals **false**.

---

## Package

| Item | Value |
|---|---|
| Source | `C:\Users\qusay\Downloads\Madrasti-batch-005.json` |
| Installed pack | `content/madrasti-curriculum-pilot/batches/batch-005.json` |
| Lessons | **50** |
| Questions | **250** |
| Image jobs | **28** (all generated + attached) |
| Recording jobs | **109** (registered for human Audio Studio; not recorded) |

---

## Dry-run → mapper fix → apply

| Step | Result |
|---|---|
| Offline dry-run | `docs/BATCH05_DRY_RUN_REPORT.json` — architecture OK |
| Listening gap | `fill_blank.audio_job_id` not preserved by mapper |
| User approval | “approve go” |
| Mapper fix | Pass through `audio_job_id` on `fill_blank` (no Arabic rewrite) |
| Re-validate | `ok_for_apply: true`, listening incompatibilities **0** |
| `import_curriculum_batch.py --batch 5 --apply` | **50 created**, 0 updated, **250** activity rows |
| `attach_batch_images.py --batch 5 --apply` | **28/28** attached |
| Pre MAD-AR-0001…0200 updated since Batch 05 | **0** |

Dictation payloads now store `audio_job_id` for `MAD-AR-0205` and `MAD-AR-0218` fill_blank rows.

---

## Images & recordings

| Item | Value |
|---|---|
| Provider | Cursor GenerateImage |
| Generated / attached | **28 / 28** |
| Recraft | not used — **$0** |
| Recording queue | `recording-queue-batch-005.json` — 109 human jobs |
| Audio Studio | `recorder_routes` batches **1–5** |
| AI TTS | **none** |

---

## Explicit non-actions

- No Batch 06  
- No Arabic AI TTS  
- No publish / school_distributed  
- No regeneration of MAD-AR-0001…0200  

Machine report: `docs/BATCH05_IMPORT_REPORT.json`
