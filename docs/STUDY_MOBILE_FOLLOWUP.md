# Mobile Interactive Learning — mandatory follow-up

**Status:** not shipped for students. Hub studio + H5P player must work first.

## Required before public launch

1. Reuse JWT / existing mobile student identity (no new accounts).
2. Wire lesson list + player to `/modules/study` with the same feature flag + allowlist.
3. Embed H5P (WebView) or custom activities; capture attempts like hub xAPI path.
4. Keep school/student entry points hidden until `STUDY_SCHOOL_SURFACES_ENABLED=true` and subscription `interactive_learning` is sold.
5. Regression: homework, live classroom, attendance unchanged.

Stub component (not in nav): `apps/mobile/src/components/StudyLockedPanel.tsx`.
