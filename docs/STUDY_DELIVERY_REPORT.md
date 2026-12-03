# Interactive Learning — Delivery Report (2026-12-03)

## Live URL
- Studio (auth required): https://madrasti.online/study/creation
- Admin nav: Dashboard → Learning Studio
- Sample H5P assets: https://madrasti.online/h5p-content/sample-true-false/

## Flags (production `/www/madrasti/apps/api/.env`)
| Flag | Value |
|------|-------|
| `STUDY_MODULE_ENABLED` | `true` |
| `STUDY_PAID_GENERATION_ENABLED` | `false` |
| `STUDY_SCHOOL_SURFACES_ENABLED` | `false` |
| `STUDY_TEST_ACCOUNT_EMAILS` | empty (platform admins still allowed) |
| `STUDY_GENERATION_BUDGET_USD` | `0` |

## What works
- DB backup + rollback notes: `/www/madrasti/backups/madrasti-20261203-041050.sql.gz`, `ROLLBACK_STUDY.md`
- MariaDB `study_*` tables created (13 tables) + `homework_assignments.study_lesson_id`
- API `/api/v1/modules/study/*` with flag + admin/allowlist guards; unauthenticated calls return 401
- Public meta: `module_enabled=true`, `school_surfaces_enabled=false`
- RTL Learning Studio shell + curriculum/lessons/queue/providers/costs/media/quality routes wired to API
- DeepSeek + Recraft settings + Test Connection endpoints; keys persist to `.env.study.local`
- Paid generation enqueue hard-blocked while paid flag is false
- Arabic normalize + n-gram embeddings (`madrasti-ar-ngram-v1`); near paraphrase ~0.68 vs unrelated ~0.11
- `h5p-standalone@3.8.2` + bundled True/False sample libraries; lesson player captures xAPI → attempts
- Package option `interactive_learning` in catalog; school/student hub routes locked
- DB-backed worker `madrasti-study-worker` active (idles; paid=false)
- Services: `madrasti-api`, `madrasti-hub`, `madrasti-study-worker` all active

## Blocked / pending your approval
- Paid DeepSeek/Recraft generation (needs keys + budget approval → set `STUDY_PAID_GENERATION_ENABLED=true` and budget)
- School/student nav and subscription enforcement exposure (`STUDY_SCHOOL_SURFACES_ENABLED`)
- Auto-generation of the 800-lesson corpus (explicitly out of scope)
- Mobile study player (stub + follow-up doc only; mandatory before public launch)

## Known gaps
- H5P coverage is not all 22 types; sample ships True/False; unsupported types use custom components later
- Embeddings are local n-gram (not neural); suitable for MariaDB without pgvector — not a substitute for a large multilingual model
- Provider “Test connection” needs real API keys; without keys tests report not configured
- Redis not used for jobs (auth-required); MariaDB queue + systemd worker instead
- Allowlist empty: only `platform_admin` can open studio until emails are added to `STUDY_TEST_ACCOUNT_EMAILS`

## Rollback
See `docs/ROLLBACK_STUDY.md` / `/www/madrasti/backups/ROLLBACK_STUDY.md`.

## Mobile follow-up
See `docs/STUDY_MOBILE_FOLLOWUP.md` and `apps/mobile/src/components/StudyLockedPanel.tsx` (not in nav).
