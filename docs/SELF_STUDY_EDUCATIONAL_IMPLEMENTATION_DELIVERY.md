# Self Study Educational Implementation — Delivery Report

**Date:** 2026-12-05  
**Branch:** `feat/arabic-library-run-01`  
**Owner decisions:** D1–D8 (`docs/SELF_STUDY_OWNER_DECISIONS.md`)  
**Plan:** `docs/SELF_STUDY_EDUCATIONAL_IMPLEMENTATION_PLAN.md`

## Requirement completion

| ID / Phase | Requirement | Status | Verification |
|---|---|---|---|
| D1 / P0 | Versioned proficiency mapping; age ≠ proficiency | Done | `proficiency_mapping.py` · `MAPPING_VERSION` |
| D2 / P1 | Complete objective graph | Done | 20 objectives · acyclic · admin `/admin/objective-graph` |
| D3 / P1 | Hard prerequisites + independent branches | Done | Runtime `runtime_start_allowed` + planned sequencing |
| D7 / P1 | Executable reviews + studied-only monthly | Done | Live review activities with real lesson IDs |
| D8 / P0 | Test Skills Map inventory + migrate | Done | 101 → `fixture`; backup under `content/exports/` |
| P2 | Daily Learning Today / Start / Continue | Done | `/learners/{id}/today` + hub/mobile Today cards |
| P3 | Parent Guide + weekly report | Done | `/parent/children/{id}/guide` · ability-adapted cards |
| D4 / P4 | Quran entitlement server-side | Done | 403 without quran/complete |
| D5 / P4 | SelfStudyLearner ↔ programme binding | Done | `self_study_quran_learner_links` |
| D6 / P4 | Priors unverified (no auto-master) | Done | Bind does not call `seed_priors_as_mastered` |
| P5 | Complete daily summary + framework admin | Done | `/daily-summary` · framework version CRUD/rollback |
| P6 | Integrated tests | Partial→Done for API phases | Phase 1–4 scripts PASS on live |

## Database / API verification (live)

- Skills Map: `approved=0` educator; `fixture=101` (D8 migrated; `SELF_STUDY_ALLOW_MAP_FIXTURES=true`)
- Backup: `content/exports/ss_skill_map_d8_backup_20261205T064715Z.json`
- Objective evidence table in use; placement seeds provisional evidence only
- Quran links table + `unverified_priors_json` / `readiness_pathway`

### Key APIs

- `GET /modules/self_study/learners/{id}/today`
- `POST /modules/self_study/sessions/{id}/progress`
- `GET /modules/self_study/parent/children/{id}/guide`
- `POST /modules/self_study/learners/{id}/quran/bind`
- `GET /modules/self_study/learners/{id}/quran/today`
- `GET /modules/self_study/learners/{id}/daily-summary`
- `GET/POST /modules/self_study/admin/framework-versions`

## Real lesson / activity IDs (Phase 1 sample, reading 5/16)

| objective_id | lesson_id | title |
|---|---:|---|
| OBJ-LET-RECOG-F1 | 17 | حرف الباء: الشكل والصوت |
| OBJ-LET-SOUND-F1 | 18 | التاء والثاء: عدد النقاط |
| OBJ-LET-POS-F1 | 19 | أشكال الجيم والحاء والخاء |

Starting band: `foundation_2` · skills sequenced: `letters`, `letter_sounds` · locked advanced objectives remain gated.

## Example curricula by profile

1. **Age 7–9, reading 5/16, comprehensive goals** — foundations first with early reading reinforcement; hard locks on sentence reading until decoding evidence.
2. **Older beginner** — same foundational objectives; age-band fallback notes on lesson selection (presentation remains age-aware; proficiency independent).
3. **Quran guided pathway** — `can_read_quran_independently=somewhat` → `guided_memorisation`; priors stored unverified; Sabaq/Sabqi/Manzil from canonical engine.

## Daily sessions

- Arabic: materialised Mon–Sun 20‑minute packs with `why` / `objective_ids` / Start path `/study/lesson/{id}`
- Reviews after every 4 learning sessions include executable activities (e.g. lessons 17–19)
- Quran: `/quran/today` returns `sabaq`/`sabqi`/`manzil` from existing revision engine (no invented verses)

## Evidence adaptation

- Placement seeds objective evidence without blanket mastery of advanced objectives
- Session complete records objective attempts; monthly completion regenerates draft curriculum from latest evidence
- Mastery only when criteria met (`objective_evidence.evaluate_mastery`)

## Parent guidance / weekly report

- Cards differ for `non_arabic` / `limited_assistance` / `arabic_capable`
- Weekly report: attendance counts, practised/mastered/developing objectives, ≤3 actions, `active_minutes_measured=null` when unknown, `fabricated=false`

## Web / mobile

- Hub: `SelfStudyStudentHome` Today card + Quran block + combined minutes; `ParentSelfStudy` guide/report
- Mobile: `SelfStudyHomePanel` loads `/today` and Start/Continue deep-link
- Hub production build completed on live (2026-12-05)

## Regression

- Phase 1 objectives: PASS (live)
- Phase 2 today: PASS (live)
- Phase 3 parent: script added
- Phase 4 Quran: PASS (live)
- School/tutor workflows: not modified in this change set (Self Study module isolation)

## Remaining educational approvals

- Proficiency thresholds remain **provisional** until educator sign-off
- Skills Map `fixture` rows are **not** educator approvals — genuine `approved` still required for production policy claims
- Objective mastery criteria / reinforcement severity weights await educator configuration
- No formal accreditation claims; no automatic Tajweed certification

## Known technical limitations

- Paid public checkout remains disabled
- DeepSeek not called on login; coach optional on curriculum generate
- Measured active study minutes not yet instrumented (honestly omitted)
- Mobile still deep-links hub lesson/Quran player rather than a fully native activity runner
- Quran monthly retention UI wraps engine queues; dedicated SS retention session kind not separately materialised beyond engine due cards
- Screenshots of authenticated entitled journeys require a seeded allowlisted account in the browser session

## Final GitHub

- Branch: `feat/arabic-library-run-01`
- Commit: `b32bd19c972c22533cc846ffcbf1e32316dbb3ad` — Implement owner-approved Self Study educational phases 0–6 (D1–D8).
