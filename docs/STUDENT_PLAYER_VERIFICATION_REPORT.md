# Student player + generation verification

**Date:** 2026-12-04  
**No production batch. No publish. Approvals remain false.**

## Canonical pages (lessons 3 & 60)

- Educational source of truth: **`content.pages`**
- `lesson.pages` is a mirror only (`ensure_canonical_pages` + export sync)
- Export check: **0** `pages`↔`content.pages` mismatches library-wide
- Production draft versions bumped (not published):
  - L3: v1→v2 (periods on definition pages)
  - L60: v1→v2 (complete sentences + newlines)

Integrity code now fails hard on `pages_content_pages_mismatch`.

## Arabic typography in real player

Verified on live `/study/lesson/*` after hub rebuild of `WordHighlightNarration` + `study-player.css`:

- Connected Arabic letters: OK
- Diacritics: OK (L3, L5, L60, L167)
- Punctuation (`.` `،`): preserved as `.whn-sep` (L60 shows `أحداثاً.` then line break)
- RTL `dir=rtl`: OK
- Paragraph breaks via `text_display=paragraphs` + `white-space: pre-wrap`

## Actual student lesson player tests

| Lesson | URL | Result |
|---|---|---|
| L5 published grammar | `/study/lesson/5?preview=1` | Page nav OK; TF scored **1/1** saved; MCQ scored **1/1** saved; audio mute control works |
| L3 review | `/study/lesson/3?preview=1` | Visual teaching + RTL/diacritics OK |
| L60 draft | `/study/lesson/60?preview=1` | Canonical prose with periods/newlines; audio gated (“لا يوجد صوت سرد معتمد بعد”) |
| L167 wizard draft | `/study/lesson/167?preview=1` | AI story + TF interaction; scoring feedback; mobile viewport OK |

Screenshots: `content/exports/screenshot_student_*.png`

## AI generation wizard (real job, not fixtures)

- Enqueued via `POST /api/v1/modules/study/jobs` (same path as GenerationWizard)
- Job **#2** → status **completed** → **lesson_id=167**
- Title: رحلة إلى الحديقة (draft)
- Pages: 3 Arabic story paragraphs with diacritics
- Activity: true_false (id 786)
- `linguistic_approved=false`, `educational_approved=false`, `school_distributed=false`
- Publish attempt: **HTTP 400** `Human approval required before publishing` — still draft

## Approvals

- Local: `test_approvals_publish_gate.py` OK
- Live: publish of temporary lesson 167 blocked without human approval chain

## Mobile

- Responsive device metrics (390×844) on real student player for L167/L60
- Native Expo app still consumes the same study lesson API; no separate mobile player rewrite in this pass

## Code changes

- `content_integrity.ensure_canonical_pages` + mismatch detector
- Lesson GET returns `pages` mirrored from `content.pages`
- Hub: punctuation-preserving WHN + `paragraphs` CSS (deployed hub rebuild)
- ActivityGames: gated stale read_record reference audio (already in tree)
