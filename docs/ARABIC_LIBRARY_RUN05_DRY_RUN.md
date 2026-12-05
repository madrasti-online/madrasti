# Arabic Library Batch 05 — Dry-run report (stop before apply)

**Date:** 2026-12-04  
**Source:** `C:\Users\qusay\Downloads\Madrasti-batch-005.json`  
**Installed pack:** `content/madrasti-curriculum-pilot/batches/batch-005.json`  
**Machine report:** `docs/BATCH05_DRY_RUN_REPORT.json`  
**Status:** Dry-run only — **no DB import, no images generated, no recording registration, no publish.**

---

## Package counts

| Item | Expected | Actual |
|---|---:|---:|
| Lessons | 50 | 50 (`MAD-AR-0201`…`0250`) |
| Questions | 250 | 250 |
| Image jobs | 28 | 28 |
| Recording jobs | 109 | 109 |
| `publication_allowed` | false | false |

### Question kinds → activity engines

| Kind | Count | Mapped engine |
|---|---:|---|
| multiple_choice | 76 | multiple_choice |
| fill_blank | 49 | fill_blanks |
| teacher_review | 47 | teacher_review |
| word_match | 33 | matching |
| classify | 18 | classify |
| sentence_order | 9 | sentence_order |
| parsing | 6 | parsing |
| read_record | 5 | read_record |
| tracing | 4 | tracing |
| story_order | 3 | story_sequence |

Unsupported kinds: **[]**

---

## Validators

| Check | Result |
|---|---|
| ID range MAD-AR-0201…0250 | OK |
| Pipeline / integrity / generation blockers | **0 blocked lessons** |
| Critical/high quality issues | **0** |
| Import `dry_run_report` unsupported | **[]** |
| Content rewritten / LLM used | **No** |

---

## Listening / dictation compatibility (reported, not fixed)

Listening lessons with `audio_required=true`:

- `MAD-AR-0205` الإملاء الصوتي للكلمات  
- `MAD-AR-0218` الإملاء الصوتي للجمل  
- `MAD-AR-0231` المحادثة في المدرسة  
- `MAD-AR-0244` القراءة الجهرية لجملة  

Findings:

- **11** recording jobs use `visibility=audio_only_before_answer` (hidden script until answer).
- All scripts: `script_status=pending_human_vocalization_approval` (human only; no AI TTS).
- **10** `fill_blank` questions (dictation on `0205` + `0218`) carry `audio_job_id`.
- **Incompatibility:** `curriculum_batch_import.question_to_payload` for `fill_blank` does **not** preserve `audio_job_id` (unlike `read_record`).  
  Code: `fill_blank_audio_job_id_not_mapped` — **not silently corrected**.
- `read_record` (`0244`) does preserve `audio_job_id` in the mapper.
- Missing `audio_job_id` refs: **none**.

---

## Apply gate

| Flag | Value |
|---|---|
| `architecture_ok` | **true** |
| `ok_for_apply` | **false** |
| `stop_before_apply` | **true** |
| Reason | Listening/dictation `fill_blank` `audio_job_id` not preserved by current mapper |

Queues prepared locally (not registered live):

- `content/madrasti-curriculum-pilot/image-queue-batch-005.json`
- `content/madrasti-curriculum-pilot/recording-queue-batch-005.json`

---

## Explicit non-actions

- No DB apply / no draft creation yet  
- No image generation  
- No human recording registration on Audio Studio  
- No AI voices  
- No publish / school_distributed  
- No Batch 06  
- No changes to MAD-AR-0001…0200  
