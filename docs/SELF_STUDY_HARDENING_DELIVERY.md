# Self Study — Educational & Functional Hardening Delivery

**Date:** 2026-12-05  
**Branch:** `feat/arabic-library-run-01`  
**Base:** `d3a2adb` + hardening commit (see GitHub)

## 1. Objective evidence integrity

| Requirement | Status | Evidence |
|---|---|---|
| Remove synthetic 2/3 and 1/4 placement counts | Done | `objective_evidence.seed_placement_into_objectives` stores `correct=0,total=0,occasions=0` |
| Idempotent placement import | Done | `placement_fingerprint` — second seed returns `[]` |
| Regen must not duplicate/inflate | Done | Hardening test PASS |
| Separate placement from mastery | Done | status=`placement_signal`; `mastered_objective_ids` excludes placement/client |
| Reject client scores as verified | Done | provenance=`client_reported_unverified`; no mastery |

## 2. Daily Learning Engine

| Requirement | Status | Evidence |
|---|---|---|
| Ordered session runner | Done | `session_runner.py` builds Study flow steps (retrieve→explain→practice→reinforce→check) |
| Not first-lesson-only redirect | Done | Multi-lesson blocks; `/sessions/{id}/runner` |
| Cross-device resume | Done | `continue_position_json.step_index` + completed keys |
| Runtime prerequisite gate | Done | 409 `prerequisite_not_mastered` |
| Server-validated activity scores | Done | Only planned `activity_id`s accepted |

Live hardening: **27 ordered steps** built for a scheduled session.

## 3. Adaptive curriculum execution

| Requirement | Status | Evidence |
|---|---|---|
| Adapt after review/monthly | Done | `curriculum_adapt.adapt_after_assessment` |
| Atomic activate when eligible | Done | Draft→active; previous archived only on activate |
| Never leave without active | Done | Draft gen keeps prior active (test PASS) |
| Skip duplicate completed reviews | Done | fingerprint check in materialise |
| Monthly on study days | Done | snaps to next selected weekday |

## 4. Objective-level content mapping

Admin: `GET /admin/objective-mapping-audit`  
Live: 20 objectives · **17 ok** · **3 missing** (`OBJ-VOW-SHORT-F1`, `OBJ-VOW-BLEND-F2`, `OBJ-DEC-WORD-F2`) — reported, not invented.

## 5. Quran Self Study

| Requirement | Status |
|---|---|
| Guided Daily Hifz steps | Done (`listening→repetition→recall→recording→self_check`) |
| Sabaq/Sabqi/Manzil | Done |
| Baseline for unverified priors | Done (`self_study_quran_evidence`, status `baseline_due`) |
| Learner-scoped evidence isolation | Done (SS evidence table; engine reuse preserved) |
| Self-reported ≠ verified / Tajweed | Done |
| Parent Quran guidance + weekly | Done |

## 6. Parent experience

- Independent Arabic + Quran weekly payloads on `/parent/children/{id}/guide` and `/weekly-report`
- Practical cards reference assigned activities
- Notification via `dispatch_notification(weekly_parent_report)`

## 7. Framework administration

- Publish validates policy (`validate_policy_payload`)
- Cache cleared on publish/rollback
- `review_every_n_lessons` loaded by materialise
- Active policy: `GET /admin/framework-policy/active`
- Thresholds remain provisional unless educator flag set

## 8. Verification

Hardening suite live: **15 PASS / 0 FAIL** (`scripts/test_self_study_hardening.py`)  
Assessment page HTTP 200 after hub rebuild.

### Remaining limitations

- Three vowel/decoding objectives lack suitable mapped lessons (honest gap)
- Native mobile still deep-links hub Study/Quran players for step UI
- Measured active study minutes still omitted when unavailable
- Full authenticated multi-sibling browser E2E screenshots require seeded allowlisted accounts
- Public paid checkout remains disabled
- School/tutor Quran mastery schema unchanged; SS isolation uses dedicated evidence table

## GitHub

- Branch: `feat/arabic-library-run-01`
