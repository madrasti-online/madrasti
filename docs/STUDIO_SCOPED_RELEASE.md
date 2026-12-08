# Learning Studio: scoped release, 2026-12-08

## Source reconciliation for implementation

At 14:22 UTC the **actual production `GET /lessons` and `GET /library/inventory` handlers**, called against one `START TRANSACTION READ ONLY` snapshot with their normal default page size, both returned **326**: 45 draft, 0 review, 184 approved, 92 published, 5 archived. Every returned lesson had a `MAD-AR-` external ID. The inventory response also reported total 326. The current Studio list's tech-demo exclusion matched zero. These are measurements, not hardcoded UI counts or deployment invariants.

The staged index and sidebar agreed on all IDs/counts on the same live read-only snapshot: **50 review** (45 draft + 5 archived), **184 approved**, **92 published**. The private history reader successfully queried the existing schema without writing a comment. A staged source/output rollback and an injected post-exchange service-health failure both restored the baseline; the fault-injection test uses disposable files and mocked services.

The API source composed over the real serving app also passed all eight HTTP/transaction regressions in a separate disposable **local** MariaDB instance, including both publish/return orderings and simultaneous retry deduplication. No mutating test was run against the production database.

Pre-push evidence: `/www/madrasti/_release_staging/studio-preview-_7qcfhar/READY.json` (preview only, **not promotable**). All twelve runtime source hashes matched the integrated worktree at the final comparison. Its staged UI suite passed 12 tests, all 124 retained chunks were fetched, and the complete SSR output hash was `2bbeb81c96887b9ac6b256876435524abb5c9e3b860c0058c8274c00e17e4fc5`. A fresh release-SHA stage is still required below.

The approved source before this change is `7d8192d27505c71aedfaee36602bb56db388d4ef`. Production's last API/Hub deployment marker is `/www/madrasti/_deploy_backups/last-api-hub-deploy.json`, 2026-12-07 18:17:50 UTC, same release SHA. **That release was scoped; not every running source is the corresponding blob at that SHA.** `find apps -newer` the marker returned exactly five APK files under `apps/api/uploads/mobile` and `apps/hub/dist/downloads`. No newer runtime source. Older `/tmp/_patch_quran_due.py` and `/tmp/hub-build-en.log` checks also found prior deployments, generated outputs and media: none are a payload. Never touch mobile/`dist`/uploads.

For parallel editors the raw production source was captured, preserving line endings, into ignored `_tmp_studio/live/<repo-relative path>` in the review worktree. No credentials, uploads or environment files were taken. Source identity (raw Git blob IDs):

- `StudioPages.tsx`: `4852e1122375e308317317c112301ae5cbe379cc` on both.
- `StudioShell.tsx`: `8707530db7aa94457bf6330c921a5dde4916c190` on both.
- `app/modules/registry.py`: `3f75ea312c80ad95dbb4e67defd7ea2309a1d21c` on both.
- `app/modules/__init__.py` and `study/library_register.py` also match (`587d22b11baa6c4c9c16673add4f86cef2d44e09`, `bc7c6d25f9a9944c7964b226950bdd0379a56b13`). The **unrelated** `study/template_registry.py` differs: live `d12bb2f31614805d0c8ded7445eb3998a8750f29` (historical), approved `491ef9c599303f906df2c3bd1811e531592daf98`. All remain untouched.
- `app/modules/study/__init__.py`: live `1a9787b7c4d14b68184512aa27e3ae9f2705f5cd`, approved `2e68945d5eb34a547a8d10173a8ac07ebf34bf2a`. Do not remove live grading endpoints or alter unrelated publish/quality logic. Approved also has a recording-cue path fallback.
- `src/lib/study-api.ts`: live `a3af0783fc8c3a30bff62b510f80d5f41d29ed33`, approved `9fa0959fdeb98978f98e8ea3f5754dd4be668505`. Live includes server scoring + curriculum assignment methods, approval promotion and explicit soft-warning UX. Do not lose unrelated public methods.
- `src/routes/study.lesson.$id.tsx`: live `a5f8d84c1846ec3f1587b14825e6d1a995c5e30c`, approved `a937951ae7dcc6e65a8cbf5a4ef54cb924140263`. Approved has self-study session progress/exit, FitStage and UI translations. Live has classroom/student player differences and Studio review actions. Preserve learner behavior on each baseline; scope queue behavior to Studio.

All three divergent **release targets** and the unrelated live template registry above are **exact Git blobs at `b7211cf67eea2863c6f5bd0a7dd44f4caac453b9`**. Do not overwrite serving files with whole approved files without reconciling. Use independent new modules where possible, or reviewed patches that apply to both source variants. The complete unchanged baseline must reproduce the serving client before any candidate is accepted.

## What is staged

`scripts/release/studio-scope-20261208.json` is the allowlist. `base` must match the Dec 7 approved bytes on the server, `historical` must match the historical commit above, and `new` must not exist. The study API module and JS client use a three-way composition over the two verified bases. Both versions of the player had an obsolete, different embedded review bar: `studio_player.py` replaces just that bar and routing controls. Its projection over the approved base must reproduce the approved candidate **byte for byte**; applying the same extraction to the historical file leaves the production learner presentation intact. No other Hub sources or API routes are removed. A new path, changed preimage, ambiguous merge, unexpected route loss or changed runtime tree aborts staging.

The control reproduced the active client's public digest `c6d87a5f2dce1d895215c586831d835e687aac6086944e22418456720ad28614` with Node `v22.23.4` and npm `10.9.9`. The full live SSR output (including 59 retained chunks from the previous release) matched the activation marker. Source, SSR and rollback snapshots stay under `/www/madrasti/_release_staging`; only file hashes go into the marker. Stage-only tests cover localhost SSR routes, every retained chunk, the pilot H5P asset, existing API route preservation, and actual read-only member ID / badge equality for each queue. The Studio route is client-rendered; successful SSR HTTP alone does not assert authenticated Studio interaction. Behavioral UI fixtures also run against the composed source in stage. The HTTP probe does not run API startup/lifespan or post any lesson changes.

## Commands for the release owner

From the reviewed worktree after pushing the same commit to approved and `main`:

```powershell
$sha = (git rev-parse HEAD).Trim()
python scripts/release/scoped_studio.py --sha $sha
# Use the SHA stage just printed, never a studio-preview-* or studio-control-* directory.
$stage = '/www/madrasti/_release_staging/studio-<12-char-sha>-<unique>'
python scripts/release/studio_cutover.py --sha $sha --stage $stage
```

The second command is a **read-only preflight** by default. It re-composes every source from Git, checks `READY.json`, the full live input trees, deployed marker, target source and staged rollback hashes, current/new SSR outputs, and same-filesystem exchange support. A SHA stage must be rebuilt if an editor changes the release or another deployment changes the baseline.

Only when assigned activation: run `python scripts/release/studio_cutover.py --sha $sha --stage $stage --activate`. The shared deployment lock spans preflight, coordinated stop, scoped source replacements, SSR exchange, restart and checks. The only installed files are the allowlisted source payload; no school/learner data, worker, migration, APK, nginx, package, configuration or content edits. Existing API startup behavior remains unchanged. It starts API then Hub, checks existing and new protected endpoints and learner/Studio pages, verifies full source/output hashes, then writes the marker. A normal failure reverts only completed replacements/exchange, restarts the previous services and verifies their digests. The stage's `cutover.jsonl` and per-file hashes also allow recovery after a host/process interruption.

To undo an activated release use `python scripts/release/studio_cutover.py --sha $sha --stage $stage --rollback`. The marker must identify that release and both serving/staged input/output states must still match. Rollback restores only the declared sources and `.output`, **never** deletes recorded reviewer comments or rolls back a database. Keep the SHA-specific stage for as long as rollback may be required.
