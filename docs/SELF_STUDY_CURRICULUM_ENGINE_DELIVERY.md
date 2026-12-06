# Self Study — Personalised Curriculum Engine Delivery

Date: 2026-12-05  
Environment: live DB `/www/madrasti`  
Test log: `docs/SELF_STUDY_CURRICULUM_ENGINE_TEST_LOG.txt`  
Raw output: `docs/SELF_STUDY_CURRICULUM_ENGINE_TEST_OUTPUT.json`

## Verdict

The curriculum engine now generates a **comprehensive Arabic plan** from approved Skills Map content, using placement weaknesses for **extra reinforcement** (not sole selection). Live mandatory tests: **20 PASS / 0 FAIL**.

## 1. Content inventory (live)

| Metric | Value |
|--------|-------|
| MAD-AR lessons audited | **250** |
| Activities | 1261 |
| Lesson statuses | draft 100, review 149, approved 1, **published 0** |
| Category coverage | letters, grammar, morphology, spelling, reading, stories, vocabulary, syntax, writing, rhetoric, literature, listening, assessment |

**Note:** Study Studio `published` count is still 0. Self Study uses **approved Skills Map entries** as the educational gate and does **not** set `school_distributed` or bypass school publish workflows. Unverified mappings remain `pending`.

## 2. Skills Map population

| Metric | Value |
|--------|-------|
| Pending mappings after batch propose | **276** (remaining) |
| Approved mappings (educational review in test / admin) | **101** |
| Approved skills | assessment, grammar, letter_sounds, letters, listening, morphology, reading, reading_comprehension, spelling, syntax, vocabulary, writing |

Batch propose maps `library_meta.category_id` → taxonomy skills. **Nothing is auto-approved.** Admin bulk approve/reject is in Self Study admin → Skills Map.

## 3. Primary case — reading **5/16**, Mon/Tue, 20 minutes

### Curriculum (real IDs)

- **24 lessons** across skills: grammar, listening, morphology, reading, reading_comprehension, spelling, syntax, vocabulary  
- **8 reinforcement** items for placement weaknesses (`reading`, `vocabulary`, plus `reading_comprehension` expansion)  
- Selection reasons include `comprehensive_age_band_coverage:7-9` and `placement_weakness_reinforcement:reading`  
- Placement weak_ids consumed: `['reading', 'vocabulary', 'reading_comprehension']`  
- Limited-evidence `grammar` and unassessed `morphology` were **not** treated as failures  

### First four weeks (Mon/Tue) — sample

| Date | Kind | Lessons |
|------|------|---------|
| 2026-12-07 | lesson | MAD-AR vocabulary pair (ids 48, 231) |
| 2026-12-08 | lesson | reading texts (40, 123) |
| 2026-12-14 | lesson | reading_comprehension stories (44, 150) |
| 2026-12-15 | lesson | spelling (35, 36) |
| 2026-12-21 | **review** | cumulative review after 4 learning sessions |
| 2026-12-22 | lesson | grammar (25, 26) |
| 2026-12-28 | lesson | listening (63, 64) |
| 2026-12-29 | lesson | morphology (31, 69) |
| 2027-01-02 | **monthly_assessment** | covers studied skills |

Full item list + schedule: `SELF_STUDY_CURRICULUM_ENGINE_TEST_OUTPUT.json` → `primary` / `primary_schedule`.

## 4. Placement integration

`generate_curriculum` / `build_plan_preview` read `profile.placement_result`:

- demonstrated strengths  
- weak skills (+ scores)  
- limited evidence (not failed)  
- unassessed (diagnostic slot when content exists; not failed)  
- recommended starting level  
- questionnaire (goals, exposure, adult help, study days)

## 5. Prerequisites

Graph in `skills_taxonomy.py` with cycle validation (PASS: no cycles). Curriculum orders skills topologically and records `prerequisite_not_ready` gaps when needed. Not `sequence_hint`-only.

## 6. DeepSeek

Integrated into `generate_curriculum`: proposes ordered allowlisted lesson IDs; invented IDs rejected; deterministic coverage retained. Live run: `source=ai_coach`, coach status `proposed`, 24 validated items.

## 7. Preview / claim / activate

- Assessment completion attaches `plan_preview` (public-safe).  
- Result page shows skills, reinforcement, first four weeks, translated weekdays.  
- Claim → draft curriculum + schedule from questionnaire.  
- Subscription activate → activate curriculum + materialise sessions (paid checkout still gated).

## 8. Adaptive behaviour tested

| Scenario | Result |
|----------|--------|
| After 4 completed learning sessions | next upcoming = **review** |
| Monthly assessment complete | new curriculum version; prior archived (`versions [2,1]`) |
| Beginner / Arabic-home weak reading / no adult help | multi-skill or gaps reported (no invention) |
| DeepSeek path | validated allowlist only |

## 9. Admin

Self Study admin sections: Content Inventory, Skills Map (batch propose + bulk approve toggles), Curricula history, AI Coach validation log.

## 10. Gaps remaining (honest)

1. Study Studio still has **0 published** lessons — Self Study catalog eligibility ≠ school publish.  
2. Many Skills Map rows remain **pending** (276) awaiting human educational approval.  
3. Listening/speaking proficiency still not inferred without evidence; listening content may require adult help flags.  
4. Hub frontend on live needs rebuild/deploy for UI preview/admin polish (API already live).  
5. Public paid checkout remains disabled by flag.  
6. Browser screenshot pass against rebuilt hub still outstanding if UI bundle not redeployed.

## Code entry points

- `apps/api/app/modules/self_study/curriculum_engine.py`  
- `skills_taxonomy.py`, `content_inventory.py`, `skill_map_batch.py`, `ai_coach.py`  
- `curriculum_routes.py`, `assessment.py`, `claim_billing_routes.py`  
- `apps/hub/.../SelfStudyAdmin.tsx`, `self-study.assessment.tsx`  
- Tests: `apps/api/scripts/test_self_study_curriculum_engine.py`
