# Mobile account storage rollout

Ship the API and hub admin document reader before the mobile build. The API's normal startup
`Base.metadata.create_all` adds `account_documents` (one private slot per user, role and kind).
It does not rewrite existing user, membership, student or tutor rows.

- Persist and back up **both** `apps/api/uploads` (public avatars) and
  `apps/api/var/account_documents` (private bytes) together with the DB. Do not mount the
  private directory as static content. All API instances need access to the same storage.
  Compose uses `/app/uploads` and `/app/var/account_documents` named volumes; if replacing
  an existing container, copy its uploads into the volume first.
- Historical ops tutor certificates stored as `uploads/tutors/<id>/doc-<hex>.*` remain
  public until moved. With the new API/hub and existing media mounted, run
  `python scripts/migrate_ops_tutor_documents.py` from `apps/api` to preview, then rerun
  with `--apply` to rewrite metadata and retire the public copies. Purge old cached URLs
  at any CDN/proxy. This migration leaves tutor photos, external URLs and the separate
  web tutor-application and school staff-management upload systems untouched.
- Old mobile school/parent document entries contain filenames only. There are no bytes to
  migrate; the app asks the owner to select and upload the file. The new self-service
  school/student/parent area is owner-only. An upload is not an approval or a school review.
- The first successful account refresh on the new mobile build seeds its encrypted offline
  profile cache. A pre-upgrade install without that cache cannot show a profile offline, but
  it retains its tokens and retries on foreground. No credential reset is needed.
