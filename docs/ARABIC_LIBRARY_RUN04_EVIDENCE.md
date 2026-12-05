# Arabic Library Run 04 — Evidence Report

**Date:** 2026-12-04  
**Scope:** Curriculum Pilot **batch-004 only** (`MAD-AR-0151` → `MAD-AR-0200`).  
**Illustrations:** 41 Cursor 2D cartoon images (no Recraft, no Arabic AI TTS).  
**Server apply:** drafts on `/www/madrasti` study DB — **not published**, **not school_distributed**, approvals **false**.

---

## Package

| Item | Value |
|---|---|
| Source file | `C:\Users\qusay\Downloads\Madrasti-batch-004.json` |
| Installed pack | `content/madrasti-curriculum-pilot/batches/batch-004.json` |
| Activities / lessons | **50** |
| Questions / tasks | **250** |
| Image jobs | **41** (all generated + attached) |
| Recording jobs | **117** (registered for human Audio Studio; not recorded) |

### Question kind counts

| Kind | Count |
|---|---:|
| multiple_choice | 237 |
| teacher_review | 6 |
| tracing | 4 |
| sentence_order | 3 |

Unsupported kinds: **0**.

---

## Dry-run + validators (before apply)

| Check | Result |
|---|---|
| Offline report | `docs/BATCH04_DRY_RUN_REPORT.json` |
| ID range MAD-AR-0151…0200 | OK (50/50) |
| Unsupported question kinds | **[]** |
| `publication_allowed` any | **false** |
| Pipeline / integrity / generation blockers | **0 blocked lessons** |
| Critical/high quality issues | **0** |
| Server `import_curriculum_batch.py --batch 4 --dry-run` | OK — 250 mapped |

No authored Arabic text was rewritten by LLM.

---

## DB apply (server)

| Step | Result |
|---|---|
| First apply attempt | Failed closed on integrity `missing_version` (import payload missing `current_version`) |
| Fix | Pass `current_version` into integrity dict in `curriculum_batch_import.py` (no content change) |
| `import_curriculum_batch.py --batch 4 --apply` | OK — **50 created**, 0 updated, 0 skipped, **250 activity rows** |
| `attach_batch_images.py --batch 4 --apply` | OK — **41/41** staged + attached |
| Baseline MAD-AR-0001…0150 count | **150 unchanged** |
| Batch 04 status | **draft**, linguistic/educational approvals **0**, school_distributed **0** |

Image assets: `https://api.madrasti.online/uploads/study/images/batch-004/{JOB_ID}.jpg` (HTTP 200 smoke on samples).

Example draft lesson IDs:

| external_id | lesson_id | cover |
|---|---:|---|
| MAD-AR-0151 | 169 | (text lesson; no image job) |
| MAD-AR-0160 | 178 | MAD-AR-0160-IM01.jpg |
| MAD-AR-0173 | 191 | MAD-AR-0173-IM01.jpg |
| MAD-AR-0200 | 218 | MAD-AR-0200-IM01.jpg |

---

## Images

| Item | Value |
|---|---|
| Provider | Cursor GenerateImage (2D cartoon) |
| Generated | **41 / 41** |
| Character consistency | Reference used for هناء / ريم / كريم+دانا+عامر / لبنى scene pairs |
| Recraft | **not used** |
| Cost | Cursor image generations only (no Recraft USD spend in this run) |

Queues:

- `content/madrasti-curriculum-pilot/image-queue-batch-004.json` → `status=generated`
- `content/madrasti-curriculum-pilot/recording-queue-batch-004.json` → 117 human jobs

Audio Studio: `recorder_routes` updated to include **batch 4** authored `recording_jobs` (human only).

---

## Student player verification (live)

| Lesson | URL | Checks |
|---|---|---|
| MAD-AR-0160 (id 178) | `/study/lesson/178?preview=1&from=studio` | Story + diacritics, illustration, MCQ interactive, audio pending |
| MAD-AR-0200 (id 218) | `/study/lesson/218?preview=1&from=studio` | Vocab text + diacritics, illustration, flashcards activity |

Screenshots (final):

- `docs/batch04-screenshots/MAD-AR-0160-player.png` / `…-story-page.png`
- `docs/batch04-screenshots/MAD-AR-0160-mcq.png` / `…-mcq-complete.png`
- `docs/batch04-screenshots/MAD-AR-0200-vocab-page.png`
- `docs/batch04-screenshots/MAD-AR-0200-flashcards.png`

Observed:

- Authored Arabic with diacritics preserved on story + vocab pages.
- Illustrations attached and visible.
- MCQ completes and unlocks Next.
- Audio note: “لا يوجد صوت سرد معتمد بعد” (expected — human recording pending).

---

## Existing library unchanged

| Check | Result |
|---|---|
| MAD-AR before Batch 04 | **150** (`0001`–`0150`) |
| MAD-AR after Batch 04 | **200** |
| Pre-150 rows `updated_at` ≥ Batch 04 create window | **0** |
| Sample activity IDs vs reference fingerprint | Match (`0001`, `0050`, `0150`) |
| Note on “166” | Historical local export size; live protected set was **150** MAD-AR |

Final machine report: `docs/BATCH04_IMPORT_REPORT.json`

---

## Image generation costs

| Item | Value |
|---|---|
| Generations | **41 / 41** Cursor Imagine |
| Recraft | **not used** — **$0.00** |
| Third-party image API | **$0.00** |
| Billing note | Cursor Imagine is plan-included usage; Cursor does not publish a fixed per-image USD rate for Imagine in this run |

---

## Findings / limitations (reported, not silently “fixed”)

1. **Image caption leak:** player shows full image brief under the illustration (includes “رسم تعليمي… بلا نص أو شعار”). Student-facing caption scrubbing should use `_student_caption` consistently; not rewritten in this run beyond attach defaults.
2. **Activity row count 253 vs 250:** three vocabulary lessons (`MAD-AR-0161`, `0174`, `0200`) show **6** DB activity rows while authored JSON has **5** questions each — likely attach/flashcard wiring side-effect. Authored questions were not LLM-edited; investigate before publish.
3. **No publish / no Batch 05.**

---

## Explicit non-actions

- No Batch 05 generation  
- No Arabic AI TTS  
- No automatic publication / school_distributed  
- No regeneration of MAD-AR-0001…0150  
- No Recraft spend  
- **Stopped after Batch 04**
