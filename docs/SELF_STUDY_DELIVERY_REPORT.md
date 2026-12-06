# Self Study Module — Final Delivery Report

Date: 2026-12-05  
Branch: `feat/arabic-library-run-01`  
Status: **Implementation complete behind feature flags. Not production-enabled. Live payments not activated.**

## Implemented features

| Phase | Scope | Status |
|-------|--------|--------|
| 1 | `SelfStudyLearner`, sole `SelfStudyParentLink`, flags, entitlements, context switching, migrate_lite | Done + tests |
| 2 | Full questionnaire, placement bank import, adaptive engine, anonymous free results | Done + tests |
| 3 | Claim handoff, plans, family discounts / renewal / proration, gated checkout | Done + tests |
| 4 | Skills Map, AI coach (DeepSeek + fallback), curriculum gaps reported (no unsuitable fill) | Done + tests |
| 5 | Quran Foundation merged/reused from `C:\Madrasti-quran`; Self Study questionnaire + entitlements glue | Done + tests |
| 6 | Student portal (`/study`), parent portal, admin Self Study section | Done |
| 7 | Mobile More → Self Study (Home/Learn/Practice/Progress/Account), onboarding CTA, hub assessment browser tests | Partial — see blockers |
| 8 | Notifications prefs + dry-run dispatch, analytics (PII-stripped), security checklist, E2E matrix automation | Done + tests |

## Reused existing functionality

- JWT auth / User accounts (no duplicate auth)
- Study Studio lesson library + interactive player
- Quran Foundation module (`/modules/quran`) — not rebuilt under Self Study
- Email (`app.services.email`) + Expo push (`app.services.push`)
- Stripe/PayPal payment helpers (checkout remains flag-gated)
- Hub design system, i18n, parent/student dashboards, mobile More menu

## Database migrations

`migrate_lite.ensure_self_study_tables` creates (among others):

- `self_study_learners`, `self_study_parent_links`
- `self_study_plans`, `self_study_family_discount_rules`, `self_study_subscriptions`
- Placement bank / questions / versions / sessions
- Curriculum / schedule / session / coach tables (ORM + create_all)
- Phase 8: `self_study_notification_preferences`, `self_study_analytics_events`
- Quran tables via `ensure_quran_tables` (reuse path)

## API changes

Base: `/api/v1/modules/self_study`

- Status, contexts, learners, parent links, plans, entitlements
- Assessment: public-status, start, questionnaire, answer, result
- Claim + billing quotes / gated activation
- Curriculum, skills map, coach recommend
- Quran questionnaire glue (product flag)
- Phase 8: notification preferences, dry-run dispatch, analytics track/summary, security checklist

## Public website

- Homepage Self Study CTA (when `module` + `public_assessment` flags on)
- `/self-study/assessment` free placement flow (no child name/email/full DOB required)

## Web and mobile screens

- Hub: assessment, student study home, parent Self Study panel, admin Self Study
- Mobile: More → Self Study panel with internal tabs; onboarding assessment link when public flag on

## Screenshots (local browser, flags on)

- `phase7-assessment-questionnaire.png` — Age step after Start
- `phase7-homepage-self-study-cta.png` — Homepage free assessment CTA

## Question bank / assessment

- Bank import path for draft 108-question Arabic placement bank
- Adaptive selection by age band; adult coverage limitation reported
- Listening items without approved audio treated as coverage gaps (not invented)

## Subscription / curriculum tests

- Phase 3: family discount + proration quotes; paid activation requires `self_study_paid_checkout_enabled`
- Phase 4: coach validates lesson IDs; deterministic fallback when DeepSeek unavailable; gaps reported

## Quran integration status

- Quran Foundation code path present under `apps/api/app/modules/quran`
- Self Study does **not** duplicate player
- `self_study_quran_enabled` defaults **off** until credentials/rights + approval
- Production QF services/config/databases were **not** overwritten

## Security and regression

- Server-side `require_learner_access` isolation (parent vs stranger verified in Phase 8)
- No `parent_user_id` on learner — sole `SelfStudyParentLink`
- Analytics strips name/email/tokens
- DeepSeek coach payload strips name/email/DOB fields
- Paid checkout, public assessment, Quran product, mobile IAP default **off** in config
- School/tutor workflows unchanged by design (context switching only)

## Feature flag status (defaults)

| Flag | Default | Production recommendation |
|------|---------|---------------------------|
| `SELF_STUDY_MODULE_ENABLED` | false | Keep off until rollout approval |
| `SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED` | false | Keep off until CTA approval |
| `SELF_STUDY_PAID_CHECKOUT_ENABLED` | false | **Do not enable** without final payment approval |
| `SELF_STUDY_QURAN_ENABLED` | false | Enable only after QF rights/credentials confirmed |
| `SELF_STUDY_MOBILE_IAP_ENABLED` | false | Pending Store compliance |
| `SELF_STUDY_TEST_ACCOUNT_EMAILS` | empty | Optional allowlist for staged testers |

## Remaining blockers

1. **Mobile device E2E** — Expo/device runtime not available in this implementation session. Code paths exist; real-device pass not claimed.
2. **Live Stripe / PayPal / IAP** — intentionally gated; no live charge tested.
3. **Placement bank** — draft / requires educational approval + calibration before production CTA.
4. **Skills Map lesson mappings** — educator approval pending; gaps reported rather than invented.
5. **Listening audio** — subset pending approved assets.
6. **Adult age-band items** — bank limitation reported by engine.

## Tests run

- `scripts/test_self_study_phase1.py` … `phase5.py` (prior phases)
- `scripts/test_self_study_phase8.py` (notifications, analytics PII, isolation, flags, quote)
- Browser: assessment Start → questionnaire; homepage CTA (local hub :5173 + API :8000 with flags on)

## Explicit non-claims

- Not deployed to production.
- Live paid subscriptions not enabled.
- Mobile device E2E not completed.
- Placement bank not educationally approved for public production use.
