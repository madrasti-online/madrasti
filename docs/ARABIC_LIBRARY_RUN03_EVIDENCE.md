# Arabic Library Run 03 — Evidence Report

**Branch:** `feat/arabic-library-run-01`  
**Scope:** Curriculum Pilot batch-003 only (`MAD-AR-0101` → `MAD-AR-0150`).  
**Illustrations:** 31 Cursor 2D cartoon images (no Recraft).  
**Server apply:** drafts on `/www/madrasti` study DB — **not published**, **not school_distributed**.

## Package

| Item | Value |
|---|---|
| File | `content/madrasti-curriculum-pilot/batches/batch-003.json` |
| Activities | 50 |
| Questions | 250 |
| Image jobs | 31 (all generated) |
| Recording jobs | 70 (not recorded; human audio pending) |

### Kind counts

| Kind | Count |
|---|---:|
| multiple_choice | 214 |
| sentence_order | 21 |
| fill_blank | 4 |
| tracing | 4 |
| story_order | 4 |
| letter_order | 3 |

Unsupported kinds: **0**.

## DB apply (server)

| Step | Result |
|---|---|
| Dry-run import | OK — 250 mapped, 0 unsupported |
| `import_curriculum_batch.py --batch 3 --apply` | OK — **50 draft lessons**, 250 activity rows |
| `attach_batch_images.py --batch 3 --apply` | OK — **31/31** staged + attached |
| Publish / school_distributed | **false** |
| Auto-approvals | **false** |

Image assets: `https://api.madrasti.online/uploads/study/images/batch-003/{JOB_ID}.jpg`

## Explicit non-actions

- No batch 4+ generation  
- No Arabic AI TTS  
- No automatic publication / school_distributed  
- No Recraft  
