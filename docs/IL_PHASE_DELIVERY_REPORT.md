# Interactive Learning Phase Delivery Report

Date: 2026-12-03  
Environment: production (`voxbulk.com` / `/www/madrasti`)  
Public school/student rollout: **not enabled for general schools** — gated by `STUDY_SCHOOL_SURFACES_ENABLED` + `interactive_learning` package option + test entitlements.

## Implemented features

- Central Learning Studio workflow: draft → review → approved → published → archived (lesson status API + Arabic studio actions).
- Lesson/activity metadata: description, proficiency, difficulty, estimated minutes, tags, standalone publish, dependency flags.
- School Interactive Learning surfaces (Arabic RTL) under school dashboard group **Interactive Learning**.
- Composite school-owned homework builder referencing published content versions (no AI regeneration on assign).
- Subscription entitlement via existing package option `interactive_learning` (`open` / `export_only` / `locked`).
- Student `/study/homework` list + `/study/homework/$id` player shell with progress posting.
- Parent read-only homework list via guardian email; progress POST blocked for parents.
- Teacher/school monitor + reports tables (completion states, per-item progress, linked classic submission).
- Platform admin monitoring + 30/15/7 IL expiry reminders.
- Tenant isolation on school library/homework endpoints.

## Working routes and menus

### Platform / Studio
| Route | Purpose |
| --- | --- |
| `/study/creation` | Learning Studio dashboard (incl. admin IL metrics) |
| `/study/creation/curriculum` | Curriculum planning |
| `/study/creation/generation` | 7-step generation wizard |
| `/study/lesson/$id` | Lesson / story player |
| `/study/library` | Studio library |
| `/dashboard/studyStudio` | Admin dashboard entry to Studio |

API (prefix `/api/v1/modules/study`):
- `/admin/monitoring`
- `/admin/expiry-reminders` (POST)
- lesson/activity status & patch endpoints

### School dashboard (Arabic)
Menu group **Interactive Learning** (`apps/hub/src/data/dashboards.ts`):
- نظرة عامة → `/dashboard/ilOverview`
- المكتبة التعليمية → `/dashboard/ilLibrary`
- منشئ الواجبات → `/dashboard/ilBuilder`
- واجبات المدرسة → `/dashboard/ilHomework`
- منهج المدرسة → `/dashboard/ilCurriculum`
- متابعة الواجبات → `/dashboard/ilMonitor`
- تقارير الطلاب → `/dashboard/ilReports`
- الاشتراك → `/dashboard/ilSubscription`

Teachers get library / builder / homework / monitor (no subscription admin page).

### Student
| Route | Purpose |
| --- | --- |
| `/study/homework` | Tabs: جديدة / حالية / مكتملة / متأخرة / نتائج |
| `/study/homework/$id` | Assembled homework + item progress |

API: `/school/homework/mine`, `/school/homework/{id}`, `/school/homework/{id}/item-progress`

## Database migrations

Applied via `ensure_invite_columns` / `migrate_lite` on API startup (MariaDB):

- `organisations.il_expiry_notified`
- `homework_assignments`: `study_lesson_id`, `interactive_items_json`, `attempt_limit`, `release_at`
- `study_lessons`: description, proficiency, difficulty, estimated_minutes, tags_json
- `study_activities`: description, standalone_available, depends_on_lesson, estimated_minutes
- `study_school_curricula`: academic_year, age_band, class_group_id, weeks_json
- `study_assignments`: description, items_json, status, release_at, attempt_limit, audience_json; `lesson_id` nullable
- table `study_item_progress`

## Subscription integration

- Reuses `SubscriptionPackage.options` containing `interactive_learning`.
- `interactive_learning_status()` in `app/core/management_access.py`:
  - **open**: option present + current subscription (or demo + option)
  - **export_only**: option present but subscription not current (historical reports; no new completion / assign)
  - **locked**: no option
- School UI shows lock/upsell when locked; backend `require_school_study_access` enforces entitlement.
- Expiry reminders: POST `/modules/study/admin/expiry-reminders` at 30/15/7 days (idempotent via `il_expiry_notified`).
- Prices are **not invented** in school UI — configured on platform subscription packages.

Verified production:
- Org 1 (Noor Academy): `mode=open`, package `starter_50`, renews `2027-01-02`, IL option on.
- Org 2 (Al-Huda): `mode=export_only`, renews `2026-12-01` (expired), `can_assign=false`, `can_view_reports=true`.

## School and teacher permissions

- School admin / manager / teacher may create interactive homework when entitlement is **open**.
- Teachers limited to authorised classes via existing class/enrollment models.
- Studio AI settings, provider keys, and publish controls remain allowlist/platform-admin only (`STUDY_TEST_ACCOUNT_EMAILS`, `require_study_admin`).
- School isolation: forging `organisation_id` of another org → 403.

## Student mobile integration status

- Hub student routes `/study/homework` and `/study/homework/$id` are live (Arabic RTL, kid player CSS).
- Progress API works for linked student accounts.
- **Not complete:** dedicated native mobile deep-links / parent-app screen wiring for IL homework; parents currently use `/study/homework` API via hub login when guardian email matches.

## End-to-end test results (production API, 2026-12-03)

Automated script `/tmp/_tmp_il_e2e.py` — **20/20 PASS**:

| Check | Result |
| --- | --- |
| Admin open published lesson 1 | PASS (`published`) |
| Admin monitoring | PASS (1 active IL subscription) |
| Expiry reminders (30-day) | PASS (sent to school@madrasti.online); second call empty |
| School entitlement open | PASS |
| Cannot forge org2 library | PASS 403 |
| School library + preview story | PASS (`رحلة إلى الحديقة`) |
| Homework «واجب الأسبوع 50» | PASS (pinned versions) |
| Teacher monitor | PASS |
| Student mine + item progress | PASS (monitor → 1 completed) |
| Parent mine + cannot submit | PASS 403 |
| Foreign org homework probe | PASS 403 |
| Assigned version retained after PATCH | PASS |
| Ordinary `/modules/learning/homework` | PASS 200 |
| Org2 export_only after expiry | PASS |

Additional composite assignment created for fuller builder coverage:
- Study assignment **#2** / homework **#10**: «واجب الأسبوع 50 — كامل»
- Items: story lesson 1 + true/false activity 1 + optional H5P lab lesson 2 + custom written
- Notifications: 3

## H5P activity and scoring

- Published standalone activity on lesson 1: H5P **true_false** (`depends_on_lesson=true`, `standalone_available`).
- Lesson 2 «مختبر H5P» used for package demos.
- Native kid games + attempt/progress endpoints preserve scores when completed through player.
- **Limitation:** full xAPI round-trip scoring UI for every H5P type inside composite homework was not re-proven in this pass beyond progress keys + prior lesson-1 game saves. Unsupported/missing scores are not invented.

## School isolation

- Org1 homework not readable via `organisation_id=2` by admin without membership (403).
- Org1 school cannot list org2 library (403).
- Org2 expired subscription cannot assign (`can_assign=false`) but can view reports (`export_only`).

## Deployment status

- API files deployed; `madrasti-api` restarted.
- Hub rebuilt (`npm run build`) and `madrasti-hub` restarted.
- Flags on production:
  - `STUDY_MODULE_ENABLED=true`
  - `STUDY_PAID_GENERATION_ENABLED=true` (budget-limited)
  - `STUDY_SCHOOL_SURFACES_ENABLED=true`
  - Studio allowlist still `admin@madrasti.online` (school surfaces use membership + entitlement, not studio allowlist)

## Backup and rollback

- Pre-phase dumps: `/www/madrasti/backups/madrasti-il-phase-20261203-052042.sql.gz`
- Post-phase dump: `/www/madrasti/backups/madrasti-il-phase-complete-20261203-052506.sql.gz` (~53KB, 71 tables; mysqldump noted missing PROCESS privilege for tablespaces — schema/data present; validate restore in staging before relying on it).
- Rollback app: redeploy previous git revision for `apps/api` + `apps/hub`, restart `madrasti-api` / `madrasti-hub` / `madrasti-study-worker`.
- Feature kill-switch: set `STUDY_SCHOOL_SURFACES_ENABLED=false` (keeps Studio; locks school IL menus/APIs).

## Remaining limitations / conflicts

1. **Architecture conflict (documented):** Studio generation remains allowlist-only; school IL is entitlement-gated separately. This is intentional — schools never receive provider credentials or generation controls.
2. First homework #1 only contained H5P lab + written item; fuller composite is assignment #2.
3. Not every listed educational activity type has a first-class native engine; unsupported types must not be reported as fully playable until implemented.
4. Parent dashboard menu does not yet include a dedicated IL entry (API parent view works).
5. Mobile app deep-link / native shell for IL homework incomplete.
6. Platform revenue metrics report subscription counts only — no invented payment amounts.
7. Early backup file size looks unusually small; take/verify a fresh full `mysqldump` before broad rollout.
8. Do not enable unrestricted public school access until product sign-off on remaining UI polish and mobile wiring.

## Architecture conflicts (pre-change)

| Conflict | Resolution |
| --- | --- |
| Allowlist Studio vs school access | Separate gates: allowlist for AI studio; `interactive_learning` + membership for school surfaces |
| Composite homework vs single-lesson homework | Extended `HomeworkAssignment.interactive_items_json` + `StudyAssignment.items_json` without replacing classic homework |
| Moodle / separate app | Rejected — reused Madrasti API, hub, MariaDB, auth |
