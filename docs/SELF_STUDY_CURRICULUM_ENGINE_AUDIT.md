# Self Study Curriculum Engine — Implementation Audit

> **HISTORICAL.** This audit described the pre-fix engine (empty Skills Map / goals-only selection).  
> Current behaviour and live test outputs: `docs/SELF_STUDY_CURRICULUM_ENGINE_DELIVERY.md`.  
> Educational source of truth and forward plan: `docs/SELF_STUDY_EDUCATIONAL_IMPLEMENTATION_PLAN.md`  
> plus `docs/ARABIC_SELF_STUDY_EDUCATIONAL_FRAMEWORK.md` and `docs/QURAN_SELF_STUDY_EDUCATIONAL_FRAMEWORK.md`.

Date: 2026-12-05  
Scope: **Read-only** audit of code + live DB. No curriculum logic changed for this report.  
Environment audited: production DB on `/www/madrasti` via `scripts/_audit_curriculum_engine.py`.

## Verdict

**Neither** “comprehensive curriculum across all skills with extra weight on weaknesses” **nor** “only weakest-skill lessons” is fully implemented in a working end-to-end sense.

What is implemented today:

1. **Deterministic curriculum generation** selects lessons only from an **approved Skills Map**, filtered mainly by **questionnaire learning goals** (not by placement accuracy such as reading 5/16).
2. On **live production**, the Skills Map table has **0 entries**, so generation produces an **empty draft curriculum** with coverage gaps — **no real lesson IDs or 4-week schedule can be materialised**.
3. **DeepSeek coach** is a **separate** recommend endpoint; it does **not** write the curriculum `items_json`. Deterministic fallback mentions placement weaknesses as `reinforcement_skills` text only.
4. Scheduling / review rules exist in code, but they only run when curriculum items exist.

---

## Actual lesson-selection logic (`curriculum_engine.generate_curriculum`)

Source: `apps/api/app/modules/self_study/curriculum_engine.py`

1. Load learner `profile_json` → `questionnaire`.
2. `goals` = questionnaire `learning_goals`, or `["comprehensive"]`.
3. Build `focus` skill ids **only from goals**:
   - `reading` → `reading`
   - `writing` → `writing`
   - `vocabulary` → `vocabulary`
   - `grammar` → `grammar`
   - `listening` → `listening`
   - `speaking` → `speaking`
   - `comprehensive` → ignored (no skill)
   - If still empty → default  
     `["letters","vowels","word_decoding","vocabulary","reading"]`
4. **Does not read** `placement_result`, `areas_requiring_improvement`, demonstrated skills, or scores such as reading 5/16.
5. Optional `focus_skills` argument exists on the function, but the HTTP route  
   `POST /learners/{id}/curriculum/generate` **never passes it**.
6. Query Skills Map: `approval_status == "approved"`, match `skill_id` in focus, optional age-band filter, optional `independent_study_suitable` when learner studies without adult help.
7. Drop mapped lessons that are missing or not `published`.
8. Sort by `sequence_hint`, then id.
9. Persist curriculum `items_json` as that list. If empty → status `draft` + gap `no_suitable_approved_content`.
10. **No** extra allocation / weighting for weaker skills. **No** automatic inclusion of non-goal foundation skills when goals are set. **No** prerequisite graph beyond `sequence_hint` ordering of approved map rows.

### Claim handoff vs curriculum

Claim stores `placement_result` into `learner.profile_json` (`claim_billing_routes.py`).  
Curriculum generation **ignores** that blob for selection.

---

## DeepSeek’s role (`ai_coach.recommend`)

- Triggered only via `POST /learners/{id}/coach/recommend?trigger=…` (initial / reassessment / adjustment intended).
- Loads **all** approved independent-suitable mapped lessons for age band (not goal-filtered the same way as curriculum).
- Calls DeepSeek with allowlisted lesson IDs + sanitized questionnaire + `placement_result`.
- Validates returned IDs against allowlist; rejects invented IDs.
- On failure → deterministic fallback: first 20 approved IDs + `reinforcement_skills` taken from `areas_requiring_improvement` skill names.
- Result is stored as `SelfStudyCoachRecommendation` only.  
  **It does not call `generate_curriculum` and does not update schedule.**

---

## Scheduling, reviews, adjustments

### Schedule (`upsert_schedule` + `materialise_upcoming_sessions`)

- Stores study days, session minutes, pace, timezone.
- Materialise walks the next N weeks (default 4):
  - On each configured weekday: schedule next curriculum item in order (cycles if needed).
  - After every **4 lesson sessions**, insert a **`review`** session (`cumulative_review`).
  - Adds a **`monthly_assessment`** marker ~day 28.
- Missed upcoming sessions can be marked missed and recreated on the next free study day (`reschedule_missed`).
- **If `items_json` is empty, materialise returns `[]`** (no weeks generated).

### Adjustments

- Completing a session records status/continue position only.
- No automatic re-generation of curriculum after placement, monthly assessment, or review.
- Coach “adjustment” trigger stores another recommendation row only.

---

## Test case: reading **5/16** (correct/total)

Assumed profile used for audit:

- Age band `7-9`
- Goals: `reading`, `vocabulary`
- Placement weakness: reading `5/16` (accuracy 0.312), vocabulary `2/4`
- Adult assistance available

### What the engine would use as focus

```json
{
  "goals": ["reading", "vocabulary"],
  "focus_skills_from_goals_only": ["reading", "vocabulary"],
  "uses_placement_weaknesses": false
}
```

Reading 5/16 **does not change** selection. The same focus would apply if reading were 15/16.

### Live DB result (2026-12-05)

```json
{
  "skill_map_total_entries": 0,
  "approved_mapped_lessons": [],
  "curriculum_item_count": 0,
  "status_if_generated": "draft",
  "coverage_gaps": [
    {"code": "missing_approved_skill_content", "skill_id": "reading"},
    {"code": "missing_approved_skill_content", "skill_id": "vocabulary"}
  ],
  "first_four_weeks_schedule": []
}
```

### Actual curriculum generated

**None.** No lesson IDs, no titles, no scheduled activities.

There is therefore **no honest list of real lesson IDs/titles for weeks 1–4** from the existing system on live data: the pipeline stops at an empty Skills Map.

---

## Missing / incomplete (as implemented)

| Gap | Evidence |
|-----|----------|
| No approved Skills Map content on live | `self_study_skill_map_entries` count = 0 |
| Placement weaknesses not used in curriculum generation | `generate_curriculum` only maps questionnaire goals |
| No comprehensive + extra-weakness blend | No weighting / dual-pass selection |
| No prerequisite engine | Only `sequence_hint` sort |
| DeepSeek coach disconnected from curriculum/schedule write path | Separate table/API only |
| No auto curriculum after assessment claim | Claim saves result; does not call generate |
| Empty schedule when no items | Materialise returns [] |
| Speaking/listening goals map to skills that may never have independent MCQ/map content | Goal map includes them; gaps reported if unmapped |
| Educator approval of map entries required | New map rows start `pending` |

---

## Code references

- Selection: `apps/api/app/modules/self_study/curriculum_engine.py` (`generate_curriculum`, `approved_mapped_lessons`, `materialise_upcoming_sessions`)
- Routes: `apps/api/app/modules/self_study/curriculum_routes.py`
- Coach: `apps/api/app/modules/self_study/ai_coach.py`
- Claim stores placement: `apps/api/app/modules/self_study/claim_billing_routes.py`
- Audit runner: `apps/api/scripts/_audit_curriculum_engine.py`

---

## Bottom line

For a student with **reading 5/16**, the **implemented** system would:

1. Focus skills = questionnaire goals (`reading`, `vocabulary`) — **not** “extra lessons because 5/16 is weak”.
2. Look up **approved** skill-map lessons for those skills.
3. On live today → **find nothing** → draft curriculum + gaps → **no 4-week timetable**.

It does **not** currently generate a comprehensive all-skills Arabic curriculum with additional weakness allocation. It also does **not** currently succeed at “weakest-skills-only” selection on live, because the map is empty.
