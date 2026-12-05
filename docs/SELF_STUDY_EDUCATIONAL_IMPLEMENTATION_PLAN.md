# Self Study — Educational Implementation Plan

**Status:** Awaiting owner approval — **do not implement until approved**  
**Date:** 2026-12-05  
**Sources of truth (permanent):**
- `docs/ARABIC_SELF_STUDY_EDUCATIONAL_FRAMEWORK.md` (v1.0 proposed)
- `docs/QURAN_SELF_STUDY_EDUCATIONAL_FRAMEWORK.md` (v1.0 proposed)

**Scope:** Independent Self Study module only. School and tutor workflows must remain unchanged.

**Branch audited:** `feat/arabic-library-run-01`  
**Related prior reports (status):**  
- `SELF_STUDY_CURRICULUM_ENGINE_DELIVERY.md` — current curriculum engine (supersedes older empty-map audit for selection behaviour)  
- `SELF_STUDY_CURRICULUM_ENGINE_AUDIT.md` — **stale** on placement/map emptiness; keep for history only

---

## 0. Executive summary

| Area | Overall |
|------|---------|
| Arabic identity, placement, claim, preview, Skills Map, comprehensive curriculum + schedule APIs | **Strong / largely in place** |
| Arabic Daily Learning Engine (Today / activity steps / resume UI) | **Missing / shell only** |
| Objective-level graph, hard prerequisites, proficiency-band mapping, evidence-driven adaptation | **Partial / incorrect vs framework** |
| Parent guide cards + real weekly reports | **Missing** (notification stubs only) |
| Quran Foundation reuse (player, programmes, SRS) | **Strong substrate** |
| Self Study Daily Hifz (Sabaq/Sabqi/Manzil), evidence provenance, SS parent Quran reports | **Missing / incorrect seeding** |
| Complete plan: two independent engines + clear combined time | **Entitlements exist; product UX missing** |
| Public paid subscriptions | **Correctly gated off** |

Highest-impact work after approval: wire Arabic Daily Learning UI → harden curriculum prerequisites/evidence → parent guidance/reports → Quran Self Study product layer on existing Quran engine → versioned framework admin.

---

## 1. Audit matrix — Arabic Self Study

Legend: **FULL** · **PARTIAL** · **MISSING** · **INCORRECT**

### 1.1 Identity, placement, claim, entitlements

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| SelfStudyLearner + sole ParentLink | FULL | `models/self_study.py`, learner/parent routes |
| Entitlements arabic / quran / complete | FULL | `entitlements.py` (plans seeded inactive) |
| Anonymous questionnaire + adaptive placement | FULL | `questionnaire.py`, `adaptive_engine.py`, `assessment.py` |
| Placement evidence distinctions (strength / developing / limited / unassessed / unassessable) | FULL | `build_result` + public_report |
| Do not use DeepSeek for live test questions | FULL | Bank items only |
| Plan preview before registration | FULL | `plan_preview` on complete + `/assessment/plan-preview` |
| Claim without retest → draft curriculum | FULL | `claim_billing_routes.py` |
| Activate after entitlement | PARTIAL | Activate hooks exist; paid checkout disabled (correct); simulate path only |
| MAD-AR available for SS without school publish | FULL | `lesson_catalog_eligible`; school flags untouched |

### 1.2 Curriculum engine

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| Consume placement + questionnaire | FULL | `_placement_signals`, `build_skill_plan` |
| Comprehensive plan + weakness reinforcement (not weakness-only) | FULL | Multi-pass `_deterministic_items`; live test 5/16 case |
| Distributed reinforcement (not all at end) | PARTIAL | Reinforcement pass after core; not yet severity-weighted or interleaved from earliest sessions by policy |
| Skill prerequisites | PARTIAL | `skills_taxonomy.PREREQUISITES`; soft gap, not hard lock |
| Versioned objective graph (stable IDs, bands, evidence types, success criteria) | MISSING | Skill-level taxonomy + free-text `learning_objective_ar` only |
| Internal proficiency bands (Foundation 1…Intermediate 2) | PARTIAL / INCORRECT naming | Uses `foundations|early_reading|…` and L1–L6; no explicit framework band map; starting band not used to filter selection |
| Skills Map propose/approve | FULL (API/UI) | Batch propose; bulk approve; many rows still pending educationally |
| DeepSeek reorder + allowlist + fallback | FULL | Inside `generate_curriculum` |
| Rolling 4-week schedule, weekdays, minutes | FULL | `materialise_upcoming_sessions` packs by budget |
| Selection reason / gaps / version history | PARTIAL | Reasons + gaps + curriculum versions exist; mapping version / evidence targets incomplete |
| Review after 4 completed learning sessions | PARTIAL | Marker session created; **no executable review activities** |
| Monthly assessment of studied material | PARTIAL / INCORRECT | ~day-28 marker; covers all curriculum skills, not studied-only; regenerates draft on complete |
| Latest `skill_evidence` drives adaptation | PARTIAL / INCORRECT | Written on complete; **not read** by `generate_curriculum` |
| Missed reschedule without punitive backlog | FULL | `reschedule_missed` |
| Do not invent IDs / fake complete curricula | FULL | Empty → gaps / limitation |

### 1.3 Daily Learning Engine & student journey

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| Today session + primary Start/Continue | MISSING (product UI) | Sessions API exists; hub `SelfStudyStudentHome` deep-links Study library |
| Ordered activity steps (retrieve → explain → practice → check) | MISSING | Sessions = packed lesson IDs, not step runners |
| Resume exact position cross-device | PARTIAL | `continue_position_json` field; no SS client wiring |
| Home / Learn / Practice / Progress / More | PARTIAL | Mobile panel tabs mostly stubs / hub links |
| No DeepSeek on login | FULL | — |
| Arabic RTL + English LTR | PARTIAL | Assessment UI improved; daily journey not built |
| Separate Arabic vs Quran for Complete + clear total time | PARTIAL | Entitlement flags; no combined daily budget UX |

### 1.4 Parent Guide & weekly report

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| Parent sees plan, week activities, progress, next actions | PARTIAL | `ParentSelfStudy.tsx` = children + entitlement flags only |
| Personalised guidance cards by adult ability / difficulty | MISSING | — |
| Weekly report with real attendance, objectives, 2–3 actions | MISSING | `weekly_parent_report` notification kind only; no builder |
| Notifications + quiet hours | FULL (infra) | Prefs + dry-run; content payloads incomplete |
| Schedule/goal edits → future only | PARTIAL | Schedule API exists |

### 1.5 Admin & AI policy

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| Inventory, Skills Map, curricula, coach log | FULL | `SelfStudyAdmin.tsx` |
| Versioned Arabic Framework editor + rollback | MISSING | — |
| Editable objective graph / thresholds / review policy | MISSING | Read-only taxonomy endpoint |
| Parent guidance templates | MISSING | — |
| Deterministic engine owns scoring/schedule/entitlements | FULL (intent) | Coach proposes only |
| Feature flags; no premature paid public | FULL | Defaults false; checkout gated |

---

## 2. Audit matrix — Quran Self Study

| Framework requirement | Status | Evidence / notes |
|---|---|---|
| Reuse QF player, library, sync, personal programmes, SRS, private recordings | FULL | `modules/quran/*` |
| Do not rebuild / overwrite prod QF / school flows | FULL | By design |
| Self Study readiness questionnaire | PARTIAL | `quran_questionnaire.py` screens + advice; no pathway IDs; weak claim→programme seed |
| Pathways (listening-supported / supported reader / independent / revision-focused) | MISSING | — |
| Prior memorisation provenance ≠ verified mastery | INCORRECT | `seed_priors_as_mastered` sets `mastered` + max interval |
| Programme goals (surah/juz) with canonical IDs | FULL (personal Quran) | Not yet SS-learner-bound product layer |
| Daily ورد الحفظ (Sabaq / Sabqi / Manzil) | PARTIAL | `build_today_payload` ≈ new/recent/older/overdue; **not** SS-branded Daily Hifz; no SS learner binding |
| Guided listen/repeat/recall/record/self-check | PARTIAL | Personal `SESSION_STEPS`; not SS Today UX |
| Evidence table (practised / self-reported / parent-observed / parent-confirmed / teacher-verified) | INCORRECT / MISSING | Collapsed mastery statuses |
| Reduce new load under revision backlog | FULL (personal) | `build_today_payload` |
| Configurable SRS intervals under educator review | PARTIAL | Defaults in `memorisation_defaults.py`; no SS framework admin |
| Cumulative review after N sessions + monthly retention | MISSING | — |
| Parent daily card + weekly Quran report (Self Study) | MISSING | School parent surfaces ≠ SelfStudyParentLink |
| DeepSeek never generates Quran text/audio/Tajweed | FULL (policy intent) | Must remain enforced |
| Entitlement gate Self Study Quran vs personal QF access | AMBIGUOUS | Personal Quran not gated by `SelfStudySubscription.quran_access` |
| Progress keyed to SelfStudyLearner | MISSING | Personal keyed by `user_id` |

---

## 3. What to reuse (do not duplicate)

| Capability | Location | Reuse for |
|---|---|---|
| Placement bank + adaptive engine + claim | `modules/self_study/assessment*`, `adaptive_engine`, `claim_billing_routes` | Arabic onboarding |
| Curriculum + Skills Map + coach | `curriculum_engine`, `skill_map_batch`, `ai_coach` | Arabic planning (extend, don’t replace) |
| Study lesson player / activities | Study Studio / library | Arabic session execution |
| Quran player, programmes, revision SRS, recordings | `modules/quran` | Quran practice substrate |
| SelfStudyLearner + ParentLink + entitlements | `self_study` models | Both products’ identity |
| Notification prefs / quiet hours | `notifications.py` | Both (extend report kinds) |
| Hub assessment wizard UI patterns | `self-study.assessment.tsx` | Visual language for daily/parent UIs |
| Feature flags | `config.py` / `access.py` | Keep products gated |

---

## 4. Conflicts & ambiguities (flagged — do not guess)

1. **Proficiency vocabulary:** Framework bands (Foundation 1/2, Beginner 1/2, Intermediate 1/2) ≠ placement codes ≠ library L1–L6. Need an **explicit approved mapping table** before filtering content by band.
2. **Objective graph vs skill map:** Framework requires granular objective IDs; current system is skill → lesson. Need owner/educator decision on whether Phase 1 hardens skill-level locks first, or introduces full objective graph immediately.
3. **Hard vs soft prerequisites:** Framework requires locked dependents; current engine soft-gaps. Approval needed to change behaviour (may empty early weeks if map incomplete).
4. **Quran personal access vs Self Study entitlement:** Should `/modules/quran/me/*` require active Self Study Quran/Complete entitlement when used from Self Study surfaces? Flagged — do not silently lock existing personal Quran users without decision.
5. **SelfStudyLearner vs Quran `user_id`:** Multi-child Complete families need per-learner Quran programmes. Binding strategy must be approved (link table vs programme.learner_id) without breaking school data.
6. **Prior memorisation seeding:** Framework forbids seeding as verified mastery; current `seed_priors_as_mastered` conflicts. Fix requires careful migration of existing personal data.
7. **Review/monthly item banks:** Framework requires executable approved activities; none exist yet for Arabic reviews or Quran monthly retention. Content source must be nominated (existing assessment category lessons vs new Self Study-only activity packs) without inventing educational items.
8. **“Test approvals” vs genuine Skills Map approvals:** Live DB already has test-approved map rows from curriculum engine tests. Need cleanup policy so test approvals are not treated as educator signoff.
9. **Stale audit doc:** `SELF_STUDY_CURRICULUM_ENGINE_AUDIT.md` contradicts current engine; mark historical only.
10. Frameworks themselves are **“proposed for educator approval”** — commercial thresholds, mastery cutoffs, SRS intervals, and Sabaq/Sabqi/Manzil quantities remain provisional until qualified review.

---

## 5. How the two engines operate independently (Complete)

```
                    SelfStudyLearner + ParentLink
                              |
              +---------------+---------------+
              |                               |
     Arabic entitlement                Quran entitlement
     (arabic | complete)               (quran | complete)
              |                               |
   Arabic Curriculum Engine          Quran Daily Hifz Engine
   + Daily Learning Engine           (wraps modules/quran)
              |                               |
     Arabic sessions / evidence        Quran sessions / evidence
              |                               |
              +-------- Parent portal --------+
                   (separate cards + combined
                    weekly time summary only)
```

**Rules:**
- Separate plans, schedules, session tables/kinds, evidence stores, and Today cards.
- Complete subscription = both entitlements true; **never merge** Arabic lessons into Quran ورد or vice versa.
- Combined UI shows **two Start/Continue actions** and a clear **total daily minutes** = Arabic session_minutes + Quran session_minutes for that weekday (if both scheduled).
- Expiry of one scope must not wipe the other product’s history.
- DeepSeek (if used) receives product-scoped allowlists only; never Quran text generation.

---

## 6. Daily sessions, parent guidance, weekly reports (target design)

### 6.1 Student daily sessions

**Arabic**
1. Open Self Study → **Today** shows today’s Arabic session (or next session + optional revision on non-study days).
2. Primary CTA Start/Continue opens ordered steps built from scheduled lesson/activity IDs (retrieve → explain/model → guided practice → reinforcement → short check), respecting time budget and `continue_position`.
3. Completion writes server-validated evidence (not client-trusted mastery).
4. After every 4 completed **learning** sessions since last completed review → cumulative review session with real activities.
5. Monthly assessment on agreed study day covering **studied** objectives only.

**Quran**
1. Today shows ورد الحفظ: Sabaq / Sabqi / Manzil / overdue as applicable (omit empty revision for true beginners).
2. Start opens existing verified player + guided steps; self-report / parent / teacher evidence stored with provenance.
3. Deterministic assembly from goal, due queue, readiness, time budget — no AI on login.

### 6.2 Personalised parent guidance

Per linked child, per product:
- Inputs: adult assistance / Arabic ability / Quran correction ability, today’s assigned work, recent difficulty, goals.
- Output: short guidance card in family language (what to do, what **not** to certify).
- Prefer educator-approved templates; DeepSeek may fill parent-friendly wording from minimised structured facts only, with deterministic fallback.
- No child-vs-child comparison.

### 6.3 Weekly reports

Generated from real session completions + evidence (no invented time/improvements):
- Attendance vs expected study days  
- Measured active time if available, else omit  
- Objectives/passages practised; mastered only with provenance  
- Upcoming reviews; limitations  
- 2–3 actionable suggestions  
Delivered via existing notification prefs + quiet hours; also visible in parent portal.

---

## 7. Phased implementation plan

### Phase 0 — Governance & fixtures (no product behaviour change)

**Work**
- Adopt both frameworks as permanent docs (done in this change set).
- Mark stale curriculum audit as historical.
- Define isolated test DB / fixture policy; inventory live Skills Map rows that are test-approved vs educator-approved.
- Draft explicit **band ↔ placement code ↔ L1–L6** mapping table for educator review (empty thresholds until approved).
- Decision log for ambiguities in §4 (owner answers required).

**Acceptance**
- [ ] Frameworks present under `docs/` and referenced here  
- [ ] Ambiguity decisions recorded or explicitly “blocked pending owner”  
- [ ] Test-vs-genuine approval inventory produced (counts only; no silent revoke without approval)

**Mandatory tests**
- Doc presence check; no behavioural regressions (smoke Self Study flags still default off).

---

### Phase 1 — Arabic Daily Learning Engine (product surface)

**Work**
- Hub + mobile: Home/Today, Learn, Practice, Progress, More wired to real session APIs.
- Start/Continue opens Study player/activities for scheduled lesson/activity IDs; persist `continue_position`.
- Non-study day: show next session + optional revision without penalty.
- Complete subscription: separate Arabic card; show scheduled minutes.

**Reuse:** existing `SelfStudySession`, Study player, entitlements.

**Acceptance**
- [ ] Today shows real upcoming/completed sessions for entitled learner only  
- [ ] Start/Continue resumes saved position  
- [ ] No DeepSeek on login  
- [ ] School Study workflows unchanged  

**Mandatory tests**
- Entitled child: Mon/Tue 20 min schedule → Today matches materialised sessions  
- Sibling isolation / unauthorised access rejected  
- Non-study day UX  
- Web + mobile smoke with real API (screenshots)  
- Empty curriculum → honest empty state (no fake lesson)

---

### Phase 2 — Arabic curriculum hardening (framework compliance)

**Work**
- Introduce versioned **objective graph** *or* approved interim skill-objective layer (per Phase 0 decision).
- Hard prerequisite locking; conditional future items; independent branches continue.
- Explicit proficiency-band filtering using approved mapping; age-appropriate presentation.
- Interleave reinforcement by severity/confidence from earliest eligible sessions (bounded policy, educator-configurable; no fixed universal %).
- Reviews and monthly assessments become **executable** activity sets covering taught objectives; review counter resets only after **completed** review.
- `generate_curriculum` / adaptation **reads** latest `skill_evidence` + review/monthly outcomes; placement remains baseline.
- Atomic apply of validated plan changes; preserve history.

**Acceptance**
- [ ] Reading 5/16 → decoding diagnostic + early reinforcement + other skills; real IDs/dates for 4 weeks  
- [ ] Missing prerequisite → dependent locked + gap; other branches proceed  
- [ ] Four completed learning sessions → one executable cumulative review; rebuild does not re-fire same review  
- [ ] Monthly covers studied material only; before/after evidence changes future priorities; history retained  
- [ ] DeepSeek invalid order/IDs → deterministic valid plan  
- [ ] MAD-AR test availability does not flip school `published` / `school_distributed`

**Mandatory tests** (framework §11 scenarios)
- Same age, different proficiency → different starts  
- Older beginner → foundations, age-appropriate  
- No adult / non-Arabic parent → independent activities + guidance hooks  
- Missing audio → no unsupported listening assessment  
- Empty/partial catalogue → limited preview  
- Mon/Tue 20 min packing + long activity resume  

---

### Phase 3 — Arabic Parent Guide + weekly reports

**Work**
- Parent portal: plan reasons, this week, progress, upcoming review, limitations.
- Guidance card generator (templates + optional DeepSeek wording).
- Weekly report builder + notification kind payload; quiet hours respected.
- Parent schedule/goal edits affect future planning only.

**Acceptance**
- [ ] Linked parent sees only their children  
- [ ] Report contains real attendance/evidence only  
- [ ] Guidance differs for Arabic-speaking vs non-Arabic vs no-adult cases  

**Mandatory tests**
- Two siblings → isolated reports  
- Quiet hours skip send  
- Preference opt-out  

---

### Phase 4 — Quran Self Study product layer

**Work**
- Resolve entitlement gating + learner binding (Phase 0 decisions).
- Readiness pathways IDs; stop seeding priors as verified mastery; store provenance + baseline revision.
- Self Study Daily Hifz UI wrapping `build_today_payload` with Sabaq/Sabqi/Manzil labels.
- Evidence semantics extension without breaking school consumers (migration plan).
- Cumulative session review + monthly retention check (practised material).
- Parent Quran cards + weekly report via SelfStudyParentLink.
- SS Quran framework admin section (policies, intervals) without duplicating conflicting global QF settings — document precedence.

**Acceptance**
- [ ] Beginner audio-guided path; no fake old revision / Tajweed claim  
- [ ] Reported prior surahs → unverified + baseline revision  
- [ ] Backlog → new load decreases  
- [ ] No Arabic parent → participation guidance without certification pressure  
- [ ] School Quran regression suite green  
- [ ] DeepSeek never emits Quran text/audio  

**Mandatory tests** (framework §13 scenarios)
- Long verse segmentation / reduced load  
- Teacher unavailable vs authorised reviewer  
- Audio/API failure → no silent success  
- Arabic-only / Quran-only / Complete / expiry / renewal  
- Web/mobile E2E real player  

---

### Phase 5 — Complete subscription UX + admin frameworks

**Work**
- Combined Today: Arabic + Quran cards + total daily minutes.
- Versioned Arabic + Quran framework editors, rollback, audit log.
- Educator approval checklist surfaces; content-readiness reports.
- Device E2E + privacy/entitlement final gates.

**Acceptance**
- [ ] Complete user sees both engines independently  
- [ ] Framework publish requires admin role; no silent migration of active learners to incompatible policies  
- [ ] Public paid still off until explicit owner approval  

**Mandatory tests**
- Complete entitlement matrix  
- Flag-off behaviour  
- No school/tutor regression  

---

## 8. Out of scope / permanent restrictions

- No changes to school curricula, homework, tutor workflows, school student records.
- No rewriting Quran verses/audio; no automated Tajweed certification in this plan.
- No inventing educational thresholds/cutoffs without educator approval (use provisional test-only policies).
- No public paid subscription activation.
- No duplicate authentication, Quran platform rebuild, or second lesson library.
- Do not treat Skills Map test approvals as educational signoff.

---

## 9. Delivery artefacts required per phase (after approval)

- Gap updates against this plan  
- Real IDs (lessons/activities/ayah ranges), before/after evidence dumps  
- Screenshots (web + mobile)  
- Known limitations  
- Educator approval checklist (unsigned until review)  
- Explicit statement that passing automated tests ≠ production readiness  

---

## 10. Approval gate

**No implementation of Phases 1–5 until the owner reviews this plan and answers the open decisions in §4** (at minimum: proficiency mapping approach, hard prerequisite timing, Quran entitlement gating, learner binding, prior-memorisation migration, review content source, test-approval cleanup).

### Requested owner decisions (checklist)

| # | Decision needed | Options / notes |
|---|---|---|
| D1 | Proficiency band mapping | Approve draft table Foundation↔placement↔L-levels |
| D2 | Objective graph depth in Phase 2 | Full objectives now vs skill-level hard locks interim |
| D3 | Hard prerequisite locking now? | Yes (may increase gaps) / defer until map denser |
| D4 | Gate personal Quran API by Self Study entitlement? | Yes for SS surfaces only / yes globally / no |
| D5 | Bind Quran programmes to SelfStudyLearner | How, without breaking school |
| D6 | Fix `seed_priors_as_mastered` | Migration strategy for existing rows |
| D7 | Review/monthly activity source | Which existing content packs |
| D8 | Cleanup test Skills Map approvals on live | Inventory + safe revoke policy |

---

*End of plan — awaiting approval.*
