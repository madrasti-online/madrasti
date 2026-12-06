# Quran Learning / Memorisation — Delivery Report

Date: 2026-12-04  
Environment: production (`voxbulk.com` / `/www/madrasti` / `madrasti.online`)  
Branch / worktree: `feat/quran-learning-memorisation`  
Surface model: **Option A** (Hub study pages for learners; no new Hub student role; no paid Quran package)

## Summary

Phases **1–6** are implemented and deployed to production:

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | QF OAuth, encrypted credentials, Settings, diagnostics, coverage gate | Live |
| 2 | Content Sync library (114/6236/83665), admin Library/Reciters, word-sync player | Live |
| 3 | School/teacher Quran nav, entitlement (`schools_enabled`), ayah-range homework + notifications | Live |
| 4 | Memorisation sessions, private recordings, teacher assessment | Live |
| 5 | Personal programmes + ayah-level SRS (1/3/7/14/30), self-assess | Live |
| 6 | Parent read-only surfaces, monitoring metrics, mobile lists + WebView player hooks, smoke + this report | Live |

## Live URLs / flags

| Surface | URL / control |
| --- | --- |
| Admin Quran | `/dashboard/quranOverview` (+ Library, Reciters, Memorisation, Settings, Monitoring) |
| School Quran | `/dashboard/quranSchool`, `quranAssign`, `quranHomework`, `quranReview` |
| Teacher Quran | `quranAssign`, `quranHomework`, `quranReview` |
| Student / independent | `/study/quran`, `/plan`, `/revision`, `/session/$id`, `/progress`, `/homework` |
| Parent Quran | `/dashboard/quranParent`, `quranParentHomework`, `quranParentProgress`, `quranParentFeedback` |
| Mobile | Expo route `/quran` + `/quran-webview` (injects Hub token) |
| Kill switches | Admin Settings: `enabled`, `schools_enabled` (no paid SKU) |
| Credentials | Encrypted at rest via `QURAN_QF_CREDENTIALS_KEY` (key present on server; secret never in report) |

## Implemented features

- Quran Foundation client-credentials auth (Basic, granular scopes, UA `Madrasti/1.0`)
- Content Sync `quran_core:1` materialised to local DB
- Shared `QuranPlayer` with verified word-level highlight when sync reciter enabled
- School homework (ayah ranges) + in-app `quran_homework` notifications
- Guided 8-step session + private recordings under `apps/api/var/quran_recordings` (auth-gated; not public `/uploads`)
- Teacher assessment: mastered / needs_revision / needs_relearning (+ `quran_assessment` / `quran_resubmission`)
- Personal programme wizard + daily new/recent/older mix + self-assess SRS
- Parent guardian-email read-only APIs and Hub pages
- Admin overview/monitoring metrics (pending aging, overdue revision, incomplete timing reciters, job pause/resume/cancel)
- Mobile native lists + in-app WebView to Hub study pages (mic via Hub MediaRecorder in WebView)

## Working API prefixes

`/api/v1/modules/quran`

- Admin: `/admin/settings`, diagnostics, sync, reciters, coverage-audit, overview, monitoring, memorisation-defaults
- School staff: `/school/status|chapters|reciters|homework|…/monitor|sessions/{id}/assess`
- Student homework: `/student/homework…`, `/student/sessions…`
- Personal: `/me/status|programme|today|revision|progress|sessions…|library|player|reciters`
- Parent (GET only): `/parent/children…/homework|progress|revision|assessments`
- Recordings: `GET /recordings/{id}/audio` (auth)

## Database tables (`migrate_lite.ensure_quran_tables`)

`quran_sync_state`, `quran_diagnostic_runs/results`, `quran_reciters`, `quran_reciter_coverage`, `quran_jobs`, `quran_chapters`, `quran_verses`, `quran_words`, `quran_assignments`, `quran_memorisation_sessions`, `quran_recordings`, `quran_assessments`, `quran_programmes`, `quran_programme_priors`, `quran_ayah_mastery`, `quran_revision_events`, `quran_personal_sessions`

## Permissions / isolation

- Platform admin: full admin surfaces
- School staff: org-scoped homework/monitor/assess; requires `enabled` + healthy + `schools_enabled`
- Personal `/me/*`: requires central `enabled` + healthy (**not** `schools_enabled`)
- Parent: `StudentProfile.guardian_email` match only; all routes GET / `read_only`; session/recording POST blocked
- Recordings never sent to QF; private storage outside StaticFiles mount

## Notifications

| Kind | When | Who |
| --- | --- | --- |
| `quran_homework` | Publish homework | Student user + guardian |
| `quran_assessment` | Teacher mastered (etc.) | Student + guardian |
| `quran_resubmission` | Needs revision / relearning | Student + guardian |

## Mobile notes

- Client: `apps/mobile/src/api/quran.ts`
- Screens: `app/(app)/quran.tsx`, `quran-webview.tsx`
- Dependency: `react-native-webview` (run `npx expo install react-native-webview` and rebuild native apps)
- WebView injects `localStorage['madrasti.api.access']` for Hub session continuity
- **Manual:** Android + iOS mic permission / recording upload verification still required on device builds

## Tests

| Check | Result |
| --- | --- |
| `scripts/test_quran_phase1_smoke.py` | Available (crypto / settings patterns) |
| `scripts/test_quran_phase6_smoke.py` | Schema + import + personal vs school gate smoke |
| Parent POST session | Blocked by design (no parent write routes) |
| Live QF diagnostics | **Use admin UI** — do not mark Passed here without attaching a real run |
| Manual word-sync listen | **Manual** — timestamps alone are not sufficient proof |

## Enablement checklist

1. Credentials saved (full secret) → Test Connection → Run Diagnostics (Production)
2. Enable integration only when healthy
3. Content Sync until library ready (114 chapters)
4. Coverage audit → enable sync memorisation only at 100%/114
5. Enable for schools when ready for school surfaces
6. Learners: `/study/quran` · Parents: dashboard Quran group · Mobile: More → Quran

## Limitations

- No AI Tajweed scoring
- Listening-only reciters: audio without word sync
- Prelive credentials limited (Surahs 1–2)
- Parent cannot start sessions or upload recordings
- Mobile WebView requires native rebuild after adding `react-native-webview`
- Full automated E2E across all roles not claimed in this report

## Rollback

1. Toggle `enabled` / `schools_enabled` off in Admin Settings  
2. Redeploy previous `apps/api` + `apps/hub` revision; restart `madrasti-api` / `madrasti-hub`  
3. DB tables are additive (`CREATE IF NOT EXISTS`); recordings live under `apps/api/var/quran_recordings`
