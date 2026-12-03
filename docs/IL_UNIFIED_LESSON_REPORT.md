# Unified Interactive Lessons — Delivery Report

Date: 2026-12-03  
Environment: production `/www/madrasti` on voxbulk.com (`madrasti.online`)  
Test case: **رحلة إلى الحديقة** (lesson id `1`) — not regenerated

## Verdict

Unified lesson structure, sequential book-style player, library one-card-per-lesson, unified flow editor, and school dependent/standalone modes are **deployed and verified** for the existing garden story. Remaining limitations are listed honestly below.

## What was implemented

| Area | Change |
| --- | --- |
| Lesson flow model | `content_json.flow` via `lesson_flow.py`; auto-backfill on GET; PUT `/lessons/{id}/flow` |
| Library cards | Studio + school library show **one card per lesson** with pages/games counts, age, category, duration, status, edit/preview |
| Sequential player | `/study/lesson/$id` shows **one step at a time** (cover → pages → activities → results) with prev/next, progress, fullscreen, mute, exit, save/resume |
| Activity gating | Required activities block **التالي** until game completion event |
| Story-relevant games | Native player prefers DeepSeek `payload` over sample H5P packages when payload has questions |
| Unified editor | `/study/creation/editor` ordered flow list, reorder (drag + ↑↓), insert, add page/game, edit page, standalone toggle, full preview |
| School modes | Lesson library = complete units; `/school/games` = standalone-only; labels مرتبط بالدرس / قابل للاستخدام المستقل |
| Progress | `StudyProgress.resume` stores step index + completed keys; GET `/progress/mine?lesson_id=` returns resume |

## Test results — رحلة إلى الحديقة

| Check | Result |
| --- | --- |
| One main library card for the story | **PASS** (DOM: 2 books total = garden + H5P lab demo lesson) |
| Associated games linked (not separate lesson cards) | **PASS** — 1 linked activity; not listed as its own lesson |
| Flow steps | **PASS** — `cover → page → page → activity → results` (5 steps) |
| Unified editor shows all steps | **PASS** — live UI verified |
| Reorder via API | **PASS** — activity inserted between pages then restored |
| Sequential player one step at a time | **PASS** — browser |
| Arabic RTL | **PASS** |
| Story-based TF questions (from payload) | **PASS** — e.g. «ذهبَ الأطفالُ إلى الحديقةِ…» |
| Next blocked until game done | **PASS** — button disabled + hint |
| Score recorded | **PASS** — 3/3 saved; attempt toast/event |
| Save/resume | **PASS** — resume `step_index` restored from API |
| School select complete lesson | **PASS** — «إضافة الدرس كاملاً» |
| School games library endpoint | **PASS** — 1 standalone game with depends_on_lesson context flag |
| Existing homework / content preserved | **PASS** — no regeneration; versions unchanged |

API smoke: `scripts/_tmp_test_unified_lesson.py`, `_tmp_test_unified_lesson2.py` on server.

## Remaining limitations (not claimed complete)

1. **Only one linked game** exists for this story in DB (true/false). Matching / sequencing / memory / fill-blanks were **not** invented or auto-appended — they appear only if generated/linked. Example structure in the brief is not mandatory.
2. Activity still has `engine=h5p` + sample path in metadata; player **overrides** to native when payload has story questions. Ideal follow-up: set `engine=custom` on publish when payload is authoritative.
3. **Illustration-per-page** in the player uses `content.images` by page index when present; this story’s cover shows in editor — page illustrations may be sparse depending on generation assets.
4. **Approval checklist UI** (illustrations, scoring, RTL, dependencies) is operational via existing status workflow + editor preview, not a separate automated QA scanner.
5. **Rewards** on results are encouraging copy + stars; deeper reward inventory integration is unchanged from prior phase.
6. School library still requires `organisation_id` for admin calls without school membership context (school UI passes org implicitly via access helper).
7. HTML5 drag-and-drop reorder works in editor; touch UX may vary by device (↑↓ always available).

## Deploy notes

- Files synced under `/www/madrasti/apps/api/app/modules/study/` and hub player/editor/school surfaces.
- `madrasti-api` restarted; hub rebuilt with `NITRO_PRESET=node-server`.
- No Moodle install; no separate player app.
