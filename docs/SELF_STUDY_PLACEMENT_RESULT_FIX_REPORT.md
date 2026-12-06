# Self Study Placement Assessment — Result Fix Report

Date: 2026-12-05  
Status: Engine + customer result UI fixed and deployed. **Educational calibration still pending.** Public access should stay provisional until educator approval.

## 1. Exact root cause

Three stacked issues — **not** “empty bank” alone:

1. **Customer UI only rendered a placeholder label**  
   API `recommended_starting_level.label_en` was literally  
   `"Recommended starting focus (uncalibrated)"` with no human-readable level text.  
   The real planning signals (`age_band`, `difficulty_hint`, demonstrated/needs_work skills) were ignored by the frontend.

2. **Result page leaked internal diagnostics**  
   Hard-coded “Calibration: requires calibration”, raw skill ids  
   (`free_writing`, `handwriting`, `speaking`, …), and “Save token ready after registration”.

3. **Engine conflated “not assessable by MCQ” with “insufficient evidence”**  
   Speaking / handwriting / free_writing were always appended to `insufficient_evidence_skills`, so customers saw them as failed coverage.  
   Additionally, age-band pooling returned **only** same-band questions when any existed, so older beginners never received foundation items (letters/vowels) from younger bands even when those skills were in focus — contributing to thin/misleading skill lists.

Questionnaire answers **were** stored, but skill-focus helpers used wrong field names (`home_language` vs `main_home_language`, etc.), so home-language / parental Arabic signals were under-used until fixed.

## 2. Question bank audit (live + local)

| Metric | Value |
|--------|-------|
| Imported | **108** |
| Usable for MCQ testing | **96** (`single_choice`) |
| Blocked listening (no approved audio) | **12** |
| Status | All usable rows `draft_review_required`; bank `draft`; `educational_approved=false`; `calibration_status=requires_calibration` |
| Correct answers preserved | **Yes** (`missing_correct=0`) |
| Age bands | 27 items each for 4–6, 7–9, 10–12, 13–16 |
| Vocabulary (usable) | 4–6:5 · 7–9:3 · 10–12:3 · 13–16:3 |
| Adult band | **0** items |

### Genuine coverage gaps (need future JSON batch — do not invent now)

- **Adult** age band: no items.
- **Listening**: 12 items blocked until approved audio.
- Age×skill thin spots (examples): older bands have little/no `letters` / `vowels` / `word_decoding` in-band (engine now cross-band selects younger items for those skills when needed).
- Skills never MCQ-assessable: speaking, handwriting, free_writing — must stay “not assessed in this format”, never “weak”.

## 3. Selection / scoring issues found

- Early stop after 16 items when first 3 focus skills had evidence — later focus skills (e.g. vocabulary) could stay thin.
- Same-band-only pool prevented foundation testing for older beginners.
- Unassessable skills listed as insufficient evidence.
- Provisional recommendation text was a non-informative placeholder.
- Frontend did not show strengths, improve areas, schedule, or topics.

## 4. Fixes implemented

### Engine (`adaptive_engine.py`)

- Cross-band selection for focus skills missing in the primary age band (prefer same-or-younger).
- Continue selecting until assessable focus skills with available items reach min evidence (or max 24 / pool exhausted).
- Questionnaire field ids aligned (`main_home_language`, mother/father Arabic, `hear_arabic_frequency`, goals, assistance).
- Separate **strengths**, **areas to improve**, **limited evidence**, **not assessed** (including format limits with plain-language reasons).
- Never treat unassessed / unassessable skills as weak.
- Evidence-based **provisional** starting labels (foundations / early reading / developing / confident) while keeping `diagnostics.calibration_status=requires_calibration` for admins.
- `public_report` payload for customers; diagnostics kept out of public UI.
- Listening stays disabled without approved audio.

### Frontend (`self-study.assessment.tsx`)

- Professional bilingual result report from `public_report`.
- Removed uncalibrated / requires calibration / save-token / raw skill-id customer copy.
- Claim token stored in `sessionStorage` only (not displayed).
- Register / Sign in CTAs for save handoff.

### Deploy

- Live API + hub rebuilt with these fixes (Quran API module not overwritten).

## 5. Scenario simulation results (server-side engine)

| Profile | Items | Provisional code | Notes |
|---------|-------|------------------|-------|
| Young beginner, non-Arabic home | 21 | foundations | Meaningful focus; speaking etc. in not-assessed only |
| Older beginner (12) | 21 | foundations | Now receives letters/vowels via cross-band |
| Home Arabic, weak reading | 16 | foundations | Reading/decoding prioritised |
| Intermediate (mixed) | 16 | early_reading / guided | Differs from beginner |
| All wrong | 16 | foundations | |
| All correct | 16 | early_reading | Distinct from all-wrong |
| No adult help | 21 | foundations | Visual/independent approach flags set |

HTTP preview from a real anonymous session (mostly-wrong beginner):  
`docs/_tmp_placement_result_preview.html` — headline **“Provisional starting point: Arabic foundations”**, 21 items, human-readable not-assessed lines, Register/Sign in, **no** calibration/token jargon.

## 6. Claim / save

- `claim_token` still returned only with completed results (API).
- UI no longer displays token status.
- Token persisted in `sessionStorage` for post-auth claim.
- Claim route remains one-time, completed-only, expiry-checked (unchanged security model).

## 7. Remaining educational calibration requirements

- Bank stays **draft** until educator approval + calibration thresholds are signed off.
- Listening audio assets still required for those 12 items.
- Adult bank batch required before adult results can be non-provisional.
- Optional: additional vocabulary/grammar items for thin age×skill cells (see gaps above).
- **Do not treat provisional labels as certified levels.**

## 8. Production flag recommendation

Keep paid checkout / Quran product / IAP **off**.  
Public assessment may remain on for controlled review of this fix, but **must not be marketed as educationally certified** until calibration approval. Prefer allowlist or temporary public CTA only during review.
