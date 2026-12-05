# Madrasti — Quran Self Study Educational Framework

**Version:** 1.0 proposed for owner and qualified Quran educator approval  
**Scope:** Independent Quran Self Study only  
**Status:** Educational and implementation specification, not external accreditation or a claim of deployed functionality.

## 1. Purpose and boundaries

Provide a structured, personalised home memorisation and revision programme for independent learners, especially children living outside the Arab world. The system assists listening, memorisation, retention and family follow-up. It does not replace a qualified Quran teacher for correcting recitation, makharij or Tajweed, and must not claim automatic certification of memorisation or recitation accuracy.

Reuse existing Quran Foundation integration, verified Quran content, player, personal programmes, verse-level revision engine, private recording support, Self Study identity, parent links and subscription entitlements. Do not rebuild the Quran platform, change existing school Quran assignments/teacher assessment flows, overwrite production Quran data/configuration or create parallel Quran text/audio sources. Arabic Self Study has a separate educational framework. Combined subscriptions expose both independent plans, with transparent total time commitments.

## 2. Educational method

Adopt a proposed adaptation of the traditional three-part memorisation approach: Sabaq (السبق), Sabqi (السبقي) and Manzil (المنزل), combined with the existing verse-level spaced revision engine. The precise definitions, frequency, quantity and verification standards must be reviewed by a qualified Quran educator. This is a structured learning method, not a religious ruling or a claim of universal or official accreditation.

| Component | Purpose | Implementation |
|---|---|---|
| Sabaq — new memorisation | Learn a manageable new portion | Select consecutive approved verses or suitable verse segments within the learner's target and ability |
| Sabqi — recent revision | Consolidate recently practised/memorised material | Prioritise recent passages, weak verses and transitions between verses |
| Manzil — older revision | Retain established memorisation | Rotate previously learned portions and schedule due/overdue retention checks |
| Relearning | Repair forgotten or difficult portions | Return to listening, supported repetition and self/qualified review before increasing new work |

New memorisation must not crowd out revision. In early sessions with no previous material, omit empty revision components and explain why. Build recent and older revision gradually as the learner gains material. Do not present a fixed ratio or number of verses as obligatory for every learner.

## 3. Readiness and learner profile

Use the existing Quran readiness questionnaire. Capture age band, Arabic reading familiarity, ability to recognise letters and vowel marks, prior reported memorisation, independent listening ability, goals (surah/juz/selected programme), adult support, reciter preference where available, study days and session length. Ask whether the parent can follow or confidently correct recitation and whether a qualified teacher is available. Collect no unnecessary personal data from children.

Proposed internal readiness pathways (not religious qualifications):
- Listening-supported beginner: learns through short, verified audio portions and repetition; may not read Arabic independently.
- Supported reader: follows the Arabic text with recitation and uses limited assistance.
- Independent memorisation learner: can follow the text and complete the practice sequence independently; accuracy still requires suitable verification.
- Revision-focused learner: reports previous memorisation and needs a retention plan and verification of its current quality.

A learner may combine these pathways across different passages. Never infer Tajweed proficiency from Arabic placement or the parent's questionnaire. Arabic literacy support may be suggested without forcing an Arabic subscription or preventing lawful Quran learning. Use only supported features and actual entitlements.

Prior memorisation reported by a learner or parent is unverified. Store provenance, date and range; schedule baseline revision to establish present retention. Do not seed an unverified report as verified mastery or defer its first review for the maximum interval merely because it was reported.

## 4. Programme and goal selection

Offer supported surah, juz or other validated Quran ranges using actual canonical metadata. A parent/learner chooses a goal or accepts an age/readiness-appropriate suggested goal, such as selected short surahs if suitable. Do not force a particular starting surah or completion date for everyone. Allow changes to future goals while retaining previously learned material in the review programme where appropriate.

Use canonical surah/ayah identifiers. Preserve exact verified Arabic text, ordering and verse boundaries. If supported, long verses can be practised using validated segments with correct audio alignment, but whole-verse and cross-verse recall must be included in consolidation. Never generate or rewrite Quran verses, translations, audio or religious rulings with DeepSeek. Use verified source data and audio permitted by the provider's rights/credentials. Confirm access and licensing before enabling the product. If text, metadata, recitation or timing assets are unavailable, show a truthful limitation and do not invent substitutes.

## 5. Daily Hifz Engine

On opening Quran Self Study, show today's ورد الحفظ, selected passage, recent review, older review, any overdue items, time estimate and Start/Continue. On non-study days show the next planned session and optional gentle revision. The learner never needs to manually design the day's programme or search the entire Quran to find assigned work. Persist exact progress and resume across devices. Do not call AI to regenerate daily work on login.

Construct the daily programme deterministically from the learner's goal, previous reported/verified memorisation, due review queue, recent errors, readiness, actual time budget, selected weekdays and available media. Review high-priority weak/overdue material first where appropriate, include recent and older revision, and allocate remaining capacity to new learning. If revision backlog or repeated difficulty exceeds the learner's capacity, reduce or pause new material. Do not increase volume based solely on the number of completed sessions. Use verse length, available word counts, actual practice duration and evidence of retention to estimate load; do not assume all verses require the same time.

Illustrative 20-minute programme: older revision 5 min, recent revision 5 min, new memorisation 7 min, self-recall 3 min. These are examples only; adjust to real readiness, due reviews and content. A new beginner may use most time for listening and repetition. Respect the total session time; allow pause/resume rather than forcing completion. Recommend consistent short practice where feasible; parents choose the schedule. Do not promise a particular completion date. Forecasts, if offered, must be explicitly conditional and derived from observed progress, not invented.

## 6. Guided memorisation session

Use the existing verified Quran player and personal programme features. For new material, guide the learner through these steps as applicable:
1. Listen to the approved recitation while following the text if able.
2. Repeat a short portion with the reciter; allow repetition count and appropriate playback controls supported by the source.
3. Practise recalling the portion without simultaneous audio; show/hide text as needed.
4. Link adjacent portions and practise their transitions; recall the complete assigned range.
5. Perform a self-check with optional private recording and playback against the verified recitation.
6. Report the result (confident recall, needs revision, needs relearning, or unable to assess). Offer parent support or qualified assessment where available.

For recent and older revision, begin with recall where feasible, reveal the text/audio for correction and repeat difficult sections. Do not treat listening to audio, repeating with text or uploading a recording as proof of memorisation. If playback or recording fails, preserve progress and offer retry or supported manual practice. Do not silently mark the task completed. Never imply that the software has heard or evaluated a recording if it has not.

## 7. Evidence, assessment and mastery semantics

Keep learning activity state and verification state separate. Reuse existing Quran mastery and revision tables where safe, extending provenance without breaking school consumers. Provide a clear migration/compatibility plan if existing `mastered` semantics are ambiguous.

| Evidence/status | Meaning |
|---|---|
| Not started | No practice recorded |
| Practised | Learner completed some/all guided steps; no accuracy claim |
| Self-reported recall | Learner says the passage can be recalled; unverified |
| Parent-observed | Parent witnessed practice/recall; no qualified accuracy claim by default |
| Parent-confirmed recall | Parent explicitly reports recall under stated conditions; distinct from teacher verification |
| Teacher-verified | Authorised, suitably qualified reviewer evaluated the defined passage using an approved rubric |
| Needs revision / relearning | Evidence or reported difficulty indicates more practice is needed; retain source |

Store passage range, evidence source, assessment date, prompts/support used, reported or evaluated result and appropriate reviewer identity when authorised. Distinguish recall retention from recitation/Tajweed quality. A parent who cannot judge pronunciation must be able to record participation without certifying correctness. A parent confirmation does not automatically become qualified teacher assessment. Where no qualified reviewer exists, show the limitation explicitly. No automated Tajweed score, voice accuracy percentage, or certificate unless a separately validated capability is approved; that capability is not part of this framework.

Qualified review, if available, may distinguish completeness, order, omissions, substitutions, prompts, fluency and recitation corrections using educator-approved rubrics. Do not generate fake reviewer results. Keep optional recordings private, with explicit age-appropriate consent, appropriate guardian controls, role-based access, retention/deletion policies and no public sharing by default. Do not send recordings to DeepSeek. Reuse existing private storage and authorisation.

## 8. Spaced revision and adaptation

Build on the existing verse-level SRS engine. The inspected existing defaults included intervals of 1, 3, 7, 14 and 30 days, 15-minute sessions, three repetitions and a five-ayah new limit. These are software defaults, not universally appropriate educational rules. Expose configurable policies to authorised administrators and have a qualified educator review them. Use earlier review for new/uncertain or difficult portions and longer intervals only as retention evidence warrants. Do not promote self-reported evidence to verified mastery when changing intervals.

Maintain recent and older review categories based on configurable age/interval/retention criteria. Prioritise due items, weak material, overdue review and transitions. Include whole-passage recall periodically so verse-level success does not mask sequencing difficulty. Schedule revision on the learner's selected days; track due date separately from scheduled date and adapt if a due date falls on a non-study day. Avoid duplicate tasks, uncontrolled backlogs and punitive catch-up. Preserve all evidence and history when goals change or subscription expires; respect access rights on renewal.

After each session, update actual practice and evidence states. Use failed or uncertain recall to shorten review intervals, reduce new material, and schedule guided relearning. Use repeated successful evidence to progress cautiously and maintain older revision. Do not infer retention merely from elapsed time. If a qualified reviewer identifies repeated errors, prioritise correction and suggest appropriate support before advancing the affected passage.

## 9. Progress reviews and family reports

Provide a short cumulative recall review after a configurable number of completed sessions (proposed initial policy: four) and a monthly retention check covering material actually practised during the period, plus relevant older review. These are additional to daily Sabaq/Sabqi/Manzil; do not replace daily review or delay urgent revision until a monthly test. Use actual study days and preserve due dates when rebuilding schedules. The number of sessions and review procedure require educator approval. Do not imply a monthly automated test certifies Hifz or Tajweed.

The learner sees goal progress, verses practised, self-reported recall, parent-observed/confirmed and teacher-verified ranges separately, revision due, next steps and encouraging feedback. Avoid misleading aggregate mastery percentages; if showing a percentage, define its denominator and evidence type. Distinguish practice time measured from estimated time. Do not compare learners competitively based on Quran memorisation or shame them for missed days.

The linked parent sees each child's actual Quran programme, today's assigned portions, what was practised, which reviews are due, verification status, challenges and next recommended support. Weekly report: actual completed sessions, practice time if measured, ranges practised/newly reported, teacher-verified portions if any, recent/older revision outcomes, limitations and two or three practical suggestions. Explain the distinction between completion and verified memorisation in plain Arabic/English.

## 10. Parent Guide — individualised support

Generate practical instructions according to the parent's declared ability, current programme, observed difficulty and available time.

| Parent situation | Guidance |
|---|---|
| Can read and confidently follow recitation | Listen to the assigned range, encourage independent recall, note prompts or mistakes; use qualified support for uncertain corrections |
| Speaks Arabic but cannot judge Tajweed | Follow the assigned text/audio if comfortable, encourage repetition; do not certify Tajweed |
| Does not speak/read Arabic | Start the correct session, play the verified reciter, provide a quiet routine, encourage practice and mark participation; no need to correct Arabic |
| No adult available during study | Use independently accessible guided playback, repetition and self-report; offer optional qualified help without implying verification |
| Child repeatedly forgets passages | Follow the programme's reduced new portion and increased revision; avoid pressure to advance |
| Recitation accuracy is uncertain | Encourage review with a qualified Quran teacher; do not instruct an unqualified parent to teach technical Tajweed rules |

Daily parent card: exact assigned surah/ayah range, duration, what to listen for or observe within the parent's capability, what not to certify, and an optional feedback action. Provide parent observation/confirmation controls with clear explanations, never default a blank form to successful recall. Keep notifications opt-in/preferences-based and respect quiet hours. Use appropriate language, age and family circumstances. Parents manage goals, duration and days for their own linked child only; no access to unrelated learners.

## 11. AI role and administrative policy

The deterministic Quran engine owns verse selection, verified source lookups, due scheduling, workload constraints, evidence semantics and entitlements. DeepSeek may explain the programme, suggest a bounded workload adjustment or produce parent guidance from minimised structured facts. It must never generate Quran text, audio, Tajweed evaluations, religious rulings or invented memorisation outcomes. Any proposed workload change must pass the deterministic policy, retain overdue review and respect the parent schedule. Do not send identifiers, raw voice data or private recordings. Prefer fixed educator-approved bilingual guidance templates where sufficient; provide safe deterministic fallback and log AI provenance/cost. Do not call AI on every login.

Add a versioned Quran Self Study Framework configuration within Self Study administration. Include readiness pathways, permitted goal templates, Sabaq/Sabqi/Manzil policy, review intervals, new-material load rules, evidence definitions, parent guidance templates, verification/recording permissions, assessment review policy and content readiness. Preserve existing Quran admin settings and school workflows; reuse compatible settings rather than maintaining conflicting duplicate values. Inspect existing revision, personal programme and parent surfaces first. Distinguish global Quran settings from Self Study-specific overrides and document precedence. Keep framework changes auditable and educator-approved.

## 12. Student experience

Integrate the current Quran programme and player into the Self Study Home/Today, Learn or Quran section, Practice/Revision, Progress and More. Show separate cards for new memorisation, recent revision and older revision, only when applicable. Start/Continue should open the correct actual guided activity, not a generic library page. Offer readable Arabic script, accessible audio controls, text hiding and optional recording where supported. Arabic RTL and English LTR must work on web and actual mobile. For Complete plans keep Arabic and Quran progress separately visible. Never use demo verses, made-up progress, or fake playback in production. If a feature is unavailable, state it clearly.

## 13. Implementation priorities and acceptance tests

Start with a gap matrix against the latest repository; build on the existing Quran Foundation and revision engine. In particular verify self-reported prior mastery seeding, preservation of evidence source, due queue logic, daily session assembly, the relationship between personal and school assessments, parent access isolation and audio/rights readiness. Do not alter existing school Quran behaviour. Test in isolated fixtures and keep production configuration unchanged without explicit approval.

Required cases:
- Beginner unable to read Arabic independently → short audio-guided new practice, no fabricated old revision or Tajweed judgement.
- Learner reporting previously memorised surahs → baseline recall/revision, clearly unverified status, no immediate teacher-verified mastery.
- Established learner → actual Sabaq, Sabqi and Manzil portions with canonical IDs, within time budget.
- Repeated forgetting or overdue revision backlog → new load decreases or pauses; weak portions get earlier review.
- Long verse → valid segmentation or reduced load, with whole-verse recall and correct transitions.
- Parent who speaks no Arabic → useful guidance and participation evidence, no pressure to certify recitation.
- Teacher unavailable → self/parent evidence persists separately, no false verification.
- Qualified authorised reviewer assessment → correct provenance and appropriate revision update; unauthorised reviewer rejected.
- Missing audio, API failure or interrupted recording → no invented content or success state; resume/retry works.
- Selected weekdays and duration → required work and monthly checks respect schedule, missed work reschedules without duplicates, due dates preserved.
- Cumulative review and monthly check → actual practised portions and retention evidence change the future workload without losing history.
- Arabic-only/Quran-only/Complete entitlement, expiry and renewal → correct access, progress preserved; siblings isolated.
- School Quran regression → existing assignments, assessment, data and access unchanged.
- Web/mobile Arabic and English end-to-end → actual player, real session progress, parent guidance and weekly report.

Deliver actual programme IDs, canonical verse ranges, due queues, before/after adaptation outputs, screenshots, access/security tests, known gaps and qualified educator review checklist. Do not label untested UI or self-reported recall as verified functionality. Public release requires owner approval, appropriate educational review, Quran content rights/credentials, privacy checks and actual device testing.
