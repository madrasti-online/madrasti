# D8 — Skills Map test approvals inventory

**Date:** 2026-12-05  
**Decision:** Owner D8 — inventory test vs genuine; migrate only confirmed test rows with audit backup.

## Live inventory (production)

| Metric | Count |
|--------|------:|
| `approval_status=approved` | 101 |
| Suspected test (`@test.local` / `ss-admin-*`) | **101** |
| Genuine educator approvals | **0** |

All approvers were ephemeral test admin accounts (`ss-admin-*@test.local`) created by curriculum engine test runs on 2026-12-05.

## Migration policy applied

1. Read-only inventory endpoint: `GET /modules/self_study/admin/skill-map/test-approvals-inventory`
2. Audited migrate: `POST /modules/self_study/admin/skill-map/d8-migrate-test-approvals`
   - Writes backup JSON under `content/exports/ss_skill_map_d8_backup_*.json`
   - Moves confirmed test rows from `approved` → `fixture` (default) or `pending`
3. Curriculum / AI coach may consume `fixture` **only** when `SELF_STUDY_ALLOW_MAP_FIXTURES=true`
4. Status `approved` is reserved for genuine educator approvals
5. Future automated tests must use isolated fixtures (`fixture`) and must not leave permanent `approved` rows

## Non-goals

- Do not delete lessons
- Do not revoke genuine educator approvals (none present at inventory time)
- Do not treat fixtures as educational sign-off
