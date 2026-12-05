# Arabic Library Run 01 — Evidence Report

**Branch:** `feat/arabic-library-run-01`  
**Scope:** Curriculum Pilot batch-001 only (50 activities / 250 questions).  
**Illustrations:** 31 Cursor 2D cartoon images (no Recraft).  
**Server apply:** drafts on `/www/madrasti` study DB — **not published**, **not school_distributed**.

## Package validation

Command: `python content/madrasti-curriculum-pilot/validate_package.py`

```
PASS: 800 unique catalog IDs/titles; 16 batches; 50 authored drafts; 750 planned
PASS: 250 question/task records; 138 recording tasks; 31 image requests
PASS: categories total 800; no published records or assumed grade mapping
```

## Dry-run import

Artifact: [docs/RUN01_DRY_RUN_REPORT.json](RUN01_DRY_RUN_REPORT.json) — 50 activities, 250 questions, 0 unsupported.

## DB apply (server)

| Step | Result |
|---|---|
| `migrate_lite.ensure_invite_columns` | OK (external_id / library_meta / approvals) |
| `import_batch_001 --apply` | OK — **50 draft lessons**, 250 activity rows |
| `attach_batch01_images --apply` | OK — **31/31** images staged + attached |
| Publish / school_distributed | **false** (unchanged) |
| Auto-approvals | **false** |

Image assets: `https://api.madrasti.online/uploads/study/images/batch-001/{JOB_ID}.jpg` (HTTP 200 smoke on IM01 samples).

Attached activity_ids: MAD-AR-0001, 0002, 0007, 0023, 0024, 0027 (5 story scenes), 0028, 0029, 0030, 0031 (5 vocab cards), 0037 (5 writing prompts).

Local copies: `content/madrasti-curriculum-pilot/generated/batch-001/`  
Queue status: `image-queue-batch-001.json` → `generated` / `cursor_generated`.

## Images

| Item | Value |
|---|---|
| Count | 31 |
| Style | Bright 2D kids cartoon (user park reference) |
| Generator | Cursor chat image gen |
| Recraft | **not used** |
| Grok/xAI spend | **not used** for this batch |
| Provenance | `cursor_generated` / `generated_internal` |

## Studio surfaces

- `/study/creation/arabic-library` — draft inventory + filters  
- `/study/creation/image-jobs` — queue reflects generated jobs  
- `/study/creation/audio-studio` — human recordings still pending  

## Remaining limitations

1. Linguistic + educational human approvals before any publication.  
2. Exact grade mapping still `pending_educator_exact_mapping`.  
3. Human audio recordings + alignment review (138 jobs).  
4. Mobile full in-app lesson player still gated; use hub preview.  
5. No separate staging host — apply was draft-only on the live study DB.

## Explicit non-actions

- No Run 02 / no 750 generation  
- No Arabic AI TTS  
- No automatic publication / school_distributed  
- No Recraft image generation  
