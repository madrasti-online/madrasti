# Arabic Library / Learning Studio — Status Report

**Date:** 2026-12-05  
**Branch:** `feat/arabic-library-run-01`  
**Live site:** https://madrasti.online

## Summary

Interactive Learning Studio is live with the MAD-AR Arabic library (250 lessons), content integrity gates, human audio studio, unique lesson covers, category title colors, and Quran kept in the admin menu.

## Library inventory (live DB)

| Metric | Count |
|---|---:|
| MAD-AR lessons | 250 |
| Lessons with unique `cover_url` | **250 / 250** |
| Missing unique covers | **0** |
| Batch 05 drafts applied | 50 (MAD-AR-0201+) |
| Earlier library (baseline + batches 01–04) | 200 |

## Covers

- Generated subject-accurate covers from lesson **title + category** only (no invented story content).
- Style lock: Muslim girl, pastel hijab, modest clothes, **no rings / earrings / jewelry**.
- Stored under `uploads/study/images/covers-v1/` and attached via `cover_url` only (pages/text not rewritten).
- Attach script: `apps/api/scripts/attach_lesson_covers.py`.

## Category title colors (approved)

Used on lesson card title boxes and the main category strip, with **white bold text** for readability:

| Category | Hex |
|---|---|
| الحروف والكتابة | `#0D9488` |
| النحو والإعراب | `#2563EB` |
| الصرف | `#C026D3` |
| الإملاء | `#D97706` |
| القصص وفهم المقروء | `#E11D48` |
| المفردات | `#0284C7` |
| التعبير والبلاغة | `#059669` |
| الاستماع والمحادثة | `#EA580C` |
| المراجعة والتقييم | `#475569` |

Shared map: `apps/hub/src/lib/category-covers.ts`.

## Learning Studio / API

- Fixed Study API 500 caused by missing `study_image_provider` / xAI settings on server Settings.
- Hardened `providers.active_image_provider()` and related getattr fallbacks.
- Restored admin menu: **Learning Studio** + **Quran** (`quranOverview`).
- Lessons list limit raised so the full library can load (not capped at 200).

## Content architecture (locked)

- Canonical educational body: `content.pages` only.
- Generation/import stays **draft** until linguistic + educational approvals.
- No auto-splitting Arabic on punctuation; no silent template surgery.
- Protection suite: `apps/api/scripts/run_content_protection_suite.py`.

## Evidence / reports

- Batch 04/05 dry-run + import reports under `docs/BATCH04_*`, `docs/BATCH05_*`
- Run evidence: `docs/ARABIC_LIBRARY_RUN01` … `RUN05_*`
- Architecture baseline: `docs/EDUCATIONAL_CONTENT_ARCHITECTURE_BASELINE.md`

## Not done / still draft policy

- No mass publish of MAD-AR drafts without dual approvals.
- No Batch 06 import.
- No AI TTS voices replacing human Audio Studio recordings.
- Cover image binaries live on the server uploads path (not required in git).

## How to verify

1. Admin → Learning Studio → مكتبة الدروس  
2. Confirm category strip colors + lesson title bars match the table above  
3. Confirm every lesson card shows a unique cover (not only category default)  
4. Admin menu still shows **Quran** next to Learning Studio  
5. `/api/v1/modules/study/status` returns 200 for allowlisted admin (not 500)
