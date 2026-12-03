# Study module rollback

Production backup: `/www/madrasti/backups/madrasti-20261203-041050.sql.gz`

## Rollback steps

1. Disable flags in `/www/madrasti/apps/api/.env`:
   - `STUDY_MODULE_ENABLED=false`
   - `STUDY_PAID_GENERATION_ENABLED=false`
   - `STUDY_SCHOOL_SURFACES_ENABLED=false`
2. `sudo systemctl stop madrasti-api madrasti-hub madrasti-study-worker` (worker if installed)
3. Restore DB from the dated dump (use the same DB user/name as `DATABASE_URL` in `.env`):
   ```bash
   gunzip -c /www/madrasti/backups/madrasti-20261203-041050.sql.gz | mysql -u USER -p DBNAME
   ```
4. Revert API/hub deploy to the pre-study revision (or redeploy previous artifact).
5. `sudo systemctl start madrasti-api madrasti-hub`
6. Confirm `/study/creation` returns locked/unavailable for public users and existing dashboard/homework/classroom still work.
