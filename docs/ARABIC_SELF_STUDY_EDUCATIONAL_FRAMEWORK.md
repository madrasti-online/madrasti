# Madrasti — Arabic Self Study Educational Framework

**Version:** 1.0 proposed for owner and educator approval  
**Scope:** Independent Arabic Self Study only  
**Status:** Educational and implementation specification; not evidence of deployment or external accreditation.

## 1. Purpose and boundaries

Madrasti supports children and young learners living outside the Arab world who learn Arabic as a second or heritage language. It supplements, rather than replaces, Arabic schools or formal curricula. The programme develops functional Modern Standard Arabic, respecting learners' existing home dialects. Age is not a proxy for proficiency. This framework must not modify school curricula, school homework, tutor workflows, school student records or Quran programme logic. Reuse the existing Study library, Self Study learner identity, parent links, entitlements, placement bank, curriculum engine and coach. Do not duplicate content or authentication.

For development and testing, treat existing lessons as available regardless of school publication status, as instructed by the owner. This does not certify educational quality or media readiness. Keep test approvals separate from genuine approvals. A Self Study release decision is independent of school publication and requires a documented content-quality/readiness review. Never alter school publication flags to enable Self Study.

## 2. Educational basis

Use communicative, proficiency-oriented objectives informed by the Council of Europe's CEFR and ACTFL proficiency guidelines, alongside explicit Arabic literacy instruction, retrieval practice, spaced review, formative assessment and mastery-based progression. These are design references, not a claim of CEFR/ACTFL alignment, accreditation or equivalence. An Arabic-as-an-additional-language educator must approve the descriptors, sequencing, rubrics and thresholds before commercial release.

Reference entry points for educational review:
- CEFR: https://www.coe.int/en/web/common-european-framework-reference-languages
- ACTFL: https://www.actfl.org/proficiency-guidelines-overview
- Education Endowment Foundation, parental engagement: https://educationendowmentfoundation.org.uk/education-evidence/guidance-reports/supporting-parents

## 3. Internal proficiency framework

Proposed internal bands; these are not school grades, age bands or certified external levels. Map existing proficiency identifiers and library levels explicitly; do not silently rename existing identifiers.

| Band | Intended outcomes | Evidence for progression |
|---|---|---|
| Foundation 1 | Recognise and distinguish letters, positional forms, sounds and short vowels; understand familiar oral words | Unseen letter/sound discrimination and supported decoding tasks; oral evidence only when appropriately assessed |
| Foundation 2 | Blend sounds, decode familiar vowelled words, recognise long vowels and common patterns; acquire basic vocabulary | Decode unfamiliar simple words within taught patterns; match words to meanings; simple transcription where supported |
| Beginner 1 | Read short sentences, understand basic instructions, form simple statements and questions | Unseen short sentences and literal comprehension; guided composition and listening tasks when available |
| Beginner 2 | Read short connected texts, understand everyday exchanges, express familiar ideas | Independent comprehension, sentence production and contextual vocabulary; appropriately assessed oral tasks |
| Intermediate 1 | Understand connected texts, describe and narrate, apply relevant grammar and morphology | New texts, connected written responses, contextual grammar and appropriate listening/speaking evidence |
| Intermediate 2 | Interpret more demanding texts, explain ideas, produce organised writing and communicate with greater independence | Varied unfamiliar tasks, coherent expression and appropriate receptive/productive evidence |

These bands are proposed initial design, not fixed learning durations or maximum attainable proficiency. Do not require an advanced learner to restart because the learner is young. Use an age-appropriate presentation of material at the demonstrated skill level. If the catalogue lacks suitable content, record a gap instead of substituting inappropriate material.

## 4. Skill model and progression

Maintain a versioned skill graph, with granular objectives rather than only broad categories. Cover oral vocabulary, listening comprehension, speaking, letter recognition, sound-letter correspondence, vowel marks, decoding, reading fluency, reading comprehension, spelling, handwriting, written expression, syntax, grammar and morphology as appropriate to the learner. Distinguish receptive recognition from productive use. Introduce oral language and vocabulary from the beginning where resources permit; grammar supports communication and literacy rather than replacing them.

Example literacy dependencies: letter recognition and relevant sound knowledge → vowelled syllable blending → word decoding → sentence reading → connected-text comprehension. Oral vocabulary and listening can develop alongside this sequence. A specific grammar objective may require vocabulary and sentence knowledge. Do not make a broad skill depend on itself. Model intra-skill prerequisites using distinct objective IDs. Avoid treating a skill scheduled for later as mastered today.

Each objective has: stable ID, band, Arabic/English descriptor, prerequisite objective IDs, evidence types, success criteria, applicable ages, required support/media, and approved lesson/activity mappings. Validate cycles and missing references. Allow independent branches to proceed when another branch is blocked. Use verified prior knowledge to bypass prerequisites; use targeted diagnostics when uncertain. A placement strength is provisional evidence, not blanket mastery of all subordinate objectives.

## 5. Placement and onboarding

Keep the free anonymous questionnaire and adaptive placement assessment. Collect only necessary non-identifying data before registration. Use age, Arabic exposure, home language, previous study, adult assistance, goals, preferred instruction language, study days and minutes. Preserve parent-reported information as a separate source of evidence. Do not use it as demonstrated performance.

Consume actual answer-level scoring, skill evidence quantity, limitations and provisional starting recommendations. A result of reading 5/16 means low performance on that test, not proof that all reading subskills or vocabulary are weak. Diagnose whether the difficulty is decoding, fluency, vocabulary or comprehension using suitable activities. Do not infer a comprehension failure merely because decoding is weak. Do not derive a certified proficiency level from an uncalibrated MCQ test.

Distinguish: demonstrated strength; developing skill; limited evidence; unassessed; temporarily unavailable assessment modality. MCQs cannot establish handwriting, spontaneous speaking or free-writing proficiency. Listening requires working approved audio. Productive tasks may use recordings or samples and qualified review; self/parent reports remain labelled. Use approved question items only; do not generate live test questions with DeepSeek.

Before registration, show a provisional starting point, real available learning priorities, all intended programme skills versus actually available skills, first four weeks if feasible, goals, schedule, limitations and the supplementary-programme disclaimer. Do not label a partial plan as complete. Securely preserve and claim the assessment and preview after registration without retesting. Create an individual draft plan; activate only after valid entitlement and release readiness.

## 6. Curriculum engine — required behaviour

1. Read the current learner's placement, questionnaire, objective-level evidence and latest framework version.
2. Resolve the starting band independently per skill. Identify unlocked objectives, uncertain prerequisites and actual weaknesses.
3. Query existing lesson mappings and verify objective, proficiency, difficulty, age suitability, adult assistance, playable activities and media availability. For testing, allow owner-designated catalogue content without requiring school publication.
4. Select a broad, balanced curriculum appropriate to the learner's current level and goals, with foundations and diagnostics where needed. Never reduce the whole curriculum to weak skills alone.
5. Add reinforcement according to weakness severity, evidence confidence, prerequisite importance and prior practice. Distribute reinforcement from the earliest appropriate sessions rather than appending all reinforcement to the end of the plan.
6. Sequence only unlocked material; where a future lesson depends on an unmastered objective, keep it conditionally planned and locked until evidence permits progression. A pending prerequisite cannot count as mastered. Revalidate after any AI reorder.
7. Materialise a rolling four-week plan, using actual existing lesson/activity IDs and duration estimates. Record selection reason, prerequisites, expected outcomes, mapping version, support requirements and evidence targets.
8. Return explicit gaps and defer unavailable activities. Do not invent content IDs, create duplicate lessons, or promise unavailable activities. Preserve curriculum versions, historical outcomes and completed sessions.

Do not use fixed universal percentages or counts for weakness reinforcement. Configure bounded planning policies under educational review. Balance coverage and targeted support, avoiding excessive repetition of a single skill. Distinguish the planned curriculum horizon from the current four-week schedule and from mastery of an entire band.

## 7. Daily Learning Engine and student journey

On opening Self Study, the learner sees today's assigned Arabic session, its objective, estimated duration, progress and a single primary Start/Continue action. No search through the library is required. On non-study days, display the next session and optional revision, without penalising the learner. Resume at the exact activity/item position across devices. Do not call DeepSeek on every login.

A session is an ordered set of executable activity steps, not merely a list of lesson titles. Use a flexible sequence: retrieve previously learned material; explain or model one new objective; guided practice; independent practice and targeted reinforcement; short check and feedback. Educational games may serve practice objectives, but are not required in every session. Use existing visual explanations, approved audio, games and assessments. Where the learner requires help, mark the step and tell the parent what to do. A child without available adult assistance must receive independently usable activities or a transparent alternative/gap.

Illustrative 20-minute session: retrieval 3 min, explanation 5 min, practice 5 min, reinforcement 5 min, check 2 min. These allocations are examples, not mandatory ratios. Respect configured time budget; split long activities at supported boundaries, never pack a 30-minute activity into a 20-minute slot without a valid continuation. Allow pausing and reasonable breaks. Schedule optional enrichment separately.

Learner screens: Home/Today, Learn (path), Practice (targeted and revision), Progress, More. Show completed/current/locked objectives, feedback and encouraging next actions. Avoid shaming language and fake mastery indicators. Support Arabic RTL and English LTR, age-appropriate accessibility and real mobile/desktop operation. Keep Arabic and Quran sessions separate even for Complete subscribers; make the total daily time commitment clear.

## 8. Assessment and adaptation

Track objective-level evidence, not just completion. Use server-scored approved activities wherever possible. Record attempts, item IDs, timestamps, modality, support level, outcomes and evidence provenance. Do not trust arbitrary client-submitted scores as mastery. Keep reported evidence separate from evaluated evidence. Do not equate a lesson viewed or game completed with mastery.

Use formative checks at the end of sessions and schedule cumulative review after every four completed learning sessions since the last completed cumulative review. Reviews contain actual approved activities covering taught objectives and previous errors. Count completed reviews so rebuilding the schedule does not repeatedly trigger the same review. Monthly assessment covers objectives actually studied, on an agreed study day, with a persistent due date and real assessment items. It must not assess future content merely because it exists in the curriculum.

Use latest skill evidence (including review and monthly results) when recomputing the learner state. Prior placement is baseline, not permanent truth. Implement a configurable, versioned mastery policy using sufficient independent evidence across multiple occasions, not one lucky answer. Exact score thresholds, item counts and review intervals require educator approval; do not invent accredited cutoffs. Until then, use explicit test-only policies and provisional labels.

If new evidence confirms a weakness, increase appropriate support and practice. If mastery is demonstrated, reduce repetition, schedule retention checks and unlock dependent objectives. If evidence is uncertain, collect further diagnostic evidence. Use spaced retrieval intervals configured by the educator, adjusted by success and overdue reviews. Preserve all completed work and in-progress checkpoints; modify only future sessions. Apply validated plan changes atomically to the active plan, avoiding a state where a draft replaces the active plan without a usable schedule. Reschedule missed sessions without duplicate bookings, resetting monthly deadlines or punitive catch-up workloads. Respect the learner's timezone and selected weekdays.

## 9. Parent Guide and weekly report

For every linked child, show: starting profile, current learning plan and reasons, today/this week's activities, completed versus expected sessions, objective-level progress, current difficulty, next actions and upcoming review. Use the family's preferred language. Distinguish observed outcomes, limited evidence and parent reports. Do not compare children against each other.

Generate a practical personalised guidance card using current evidence and adult availability. Examples (not canned diagnoses):
- Arabic-speaking parent: practise the actual vocabulary or sentence pattern from today's lesson in a short household conversation; let the child answer independently.
- Non-Arabic-speaking parent: help the child start the session, play approved audio, encourage repetition and check completion; no requirement to correct pronunciation or supply answers.
- Weak decoding: use the current taught letter/vowel patterns in short supported practice; do not insist on long text reading.
- No adult available: prioritise independent activities and offer a clear optional support suggestion.
- Repeated difficulty: shorten practice, revisit prerequisite material, and recommend qualified help when needed.

Weekly reports contain actual attendance, active learning time where measured, objectives practised/mastered (with evidence source), recent assessment results, limitations, progress trends where enough evidence exists and two or three actionable suggestions for the coming week. Do not invent improvements or time spent. Parents may change schedule, goals and availability; changes affect future planning only. Respect child privacy and linked-parent access. Provide notifications according to preferences and quiet hours, with no compulsory daily spam.

## 10. DeepSeek and administration

The deterministic engine owns objective state, prerequisite checks, eligibility, scheduling, scoring, mastery and entitlements. DeepSeek may propose sequence changes, reinforcement priorities and parent-friendly explanations from minimised learner signals and actual approved candidate metadata. Validate structured output against the exact candidate allowlist, objective graph, proficiency, support/media restrictions and coverage. A valid ID is necessary but not sufficient. Reject invalid ordering and use a deterministic fallback. Do not send child identifiers, recordings or unnecessary personal data. Log framework version, decision provenance, rejection reasons, token usage and cost. No open-ended child chatbot is required.

Add or extend Self Study administration with a versioned Arabic Framework editor, objective/skill graph, level descriptors, thresholds, review policy, mapping coverage, content readiness, curriculum inspection, diagnostics, parent guidance templates and test preview. Preserve existing workflows and permissions. New mappings are proposed for review; owner-directed test availability is not educational signoff. Review changes before publishing a framework version and retain rollback/version history. Do not migrate active learners silently to incompatible policies.

## 11. Implementation priorities and acceptance tests

Reuse the existing engine and repair it rather than replacing the module. Before coding, compare this specification with current branch and record a gap matrix. In particular verify proficiency filtering, hard prerequisite unlocking, distributed reinforcement, use of latest skill_evidence, actual review/assessment execution, duration/weekday handling and today/continue UI. Inspect test fixture approvals and clean up any test-only production records safely; do not revoke genuine approvals. Test in an isolated database.

Required scenarios:
- Same age, very different proficiency → different appropriate starting objectives. Older beginner still receives foundations with age-appropriate presentation.
- Reading 5/16 → targeted decoding diagnostic and reinforcement from early eligible sessions, alongside other appropriate skills. Do not automatically label all comprehension/vocabulary as failed. Show real lesson IDs, outcomes and dates for four weeks.
- Missing prerequisite content → dependent activity stays locked; explicit gap, independent branches can continue.
- No adult or non-Arabic-speaking parent → feasible activities and appropriate guidance.
- Missing audio → no unsupported listening assessment; playable alternative or gap.
- Four completed learning sessions → executable cumulative review once; completing review resets the counter.
- Improved and worsened monthly performance → demonstrably different future objective/lesson priorities from the same initial placement; active schedule remains available; history retained.
- Monday/Tuesday, 20 minutes → all required sessions including assessment respect the selected days and budget; long activities resume correctly.
- Empty/partial catalogue → honest limited preview, no fake curriculum; test availability never changes school publishing.
- DeepSeek invalid IDs or unsafe order, timeout → deterministic valid plan.
- Anonymous preview → secure claim → entitlement activation → daily lesson → progress → parent report; verify isolation across siblings and unauthorised accounts.
- Arabic/English, web and actual mobile runtime; verify UI is connected to real APIs, not demo data.

Deliver actual test outputs, real lesson/activity IDs, evidence before/after adaptation, screenshots, known limitations, and educator approval checklist. Do not declare production readiness from a count of passing assertions alone. No public paid launch until owner approval and outstanding educational, privacy, entitlement and device checks are resolved.
