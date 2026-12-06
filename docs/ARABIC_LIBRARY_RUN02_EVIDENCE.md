# Arabic Library Run 02 — Evidence Report

**Branch:** `feat/arabic-library-run-01`  
**Scope:** Curriculum Pilot batch-002 only (`MAD-AR-0051` → `MAD-AR-0100`).  
**Illustrations:** 31 Cursor 2D cartoon images (no Recraft).  
**Server apply:** drafts on `/www/madrasti` study DB — **not published**, **not school_distributed**.

## Package

| Item | Value |
|---|---|
| File | `content/madrasti-curriculum-pilot/batches/batch-002.json` |
| Activities | 50 |
| Questions | 250 |
| Image jobs | 31 (all generated) |
| Recording jobs | 65 (not recorded; human audio pending) |

### Kind counts

| Kind | Count |
|---|---:|
| multiple_choice | 216 |
| sentence_order | 20 |
| tracing | 4 |
| story_order | 4 |
| fill_blank | 3 |
| letter_order | 3 |

Unsupported kinds: **0**.

## DB apply (server)

| Step | Result |
|---|---|
| Dry-run import | OK — 250 mapped, 0 unsupported |
| `import_curriculum_batch.py --batch 2 --apply` | OK — **50 draft lessons**, 250 activity rows |
| `attach_batch_images.py --batch 2 --apply` | OK — **31/31** staged + attached |
| Publish / school_distributed | **false** |
| Auto-approvals | **false** |

Image assets: `https://api.madrasti.online/uploads/study/images/batch-002/{JOB_ID}.jpg`

## Player fixes included with this run

- `fill_blank` import now passes `accepted_answers`
- `story_order` tokens → cards mapping
- MCQ client accepts `correct_option_ids`
- Importer generalized: `import_batch(batch_num=…)`

## Remaining limitations

1. Linguistic + educational human approvals before publication.  
2. Exact grade mapping still pending educator.  
3. Human audio still not recorded.  
4. Draft-only on live study DB (no separate staging host).

## Explicit non-actions

- No batch 3+ generation  
- No Arabic AI TTS  
- No automatic publication / school_distributed  
- No Recraft  
