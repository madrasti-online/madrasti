# Mobile fixes: stage only the affected production surfaces

The old admin drawer opens a plain link. The Hub stores its bearer in local storage and the document API accepts an authorization header, not a cookie. A browser navigation cannot authenticate this download. Do not put that bearer in a URL or make the files public to avoid this Hub update.

## What goes to production

The Hub source allowlist is exactly `apps/hub/src/components/dash/AdminTutorDrawer.tsx`. The mobile shared locale package is not imported by the Hub. Its source/public inputs are **not** a clean checkout: `scripts/release/scoped-hub-20261207.json` pins the live tree, dependency toolchain, live-only public assets and historical Git revisions. The helper archives 1,338 inputs on the host. The control client must match **all** existing served assets in both name and bytes; the actual and installed dependency versions/integrities must match. Two captured Tailwind utilities reproduce existing styles without shipping source backups. Candidate inputs must differ only in the drawer.

The runtime API path allowlist and old Git blob IDs are in `scripts/release/scoped-api-20261207.json`; null means that the path must not exist. The Quran paths under `already_live_verify_only` are checked against the release bytes but not replaced: both hotfixes are already running. New tests are for release validation, not production imports. Do not copy Compose, nginx, APKs, shared mobile source, the database, private recordings, `uploads`, `var`, or configuration as part of this deployment.

## Prepare from a specific SHA

Use the full pushed commit shared by the approved branch and `main`. In the release worktree, PowerShell:

```powershell
$sha = (git rev-parse HEAD).Trim()
git ls-remote origin refs/heads/feat/arabic-library-run-01 refs/heads/main
python scripts/release/scoped_hub.py --sha $sha
```

The staging helper verifies the remote approved head, reads both helper and drawer **from that commit**, and returns `/www/madrasti/_release_staging/hub-<sha-prefix>-<unique>`. It performs builds and HTTP checks on a spare loopback port and does not change the live source/output or restart any unit. A `--preview` stage is not a release artifact.

The selected stage must contain `READY.json` with `release == $sha`, `input-hashes.json`, private `baseline-inputs.tgz`, and `hub/.output/`. The control gate covers hashed client chunks and public assets. Nitro needs a build-time asset index: the last build registers the previous release’s changed chunk filenames too. Every retained chunk is served and its bytes rehashed over HTTP in the smoke test. Existing open tabs can load their lazy routes after cutover.

For the API payload from the same commit, in PowerShell:

```powershell
$manifest = ((git show "${sha}:scripts/release/scoped-api-20261207.json") -join "`n") | ConvertFrom-Json
$files = @($manifest.files.psobject.Properties.Name)
$archive = Join-Path $env:TEMP "madrasti-scoped-api-$sha.tar"
git archive --format=tar "--output=$archive" $sha -- @files
if ($LASTEXITCODE -ne 0) { throw 'git archive failed' }
git diff --name-status $manifest.base $sha -- apps/api/app apps/api/requirements.txt apps/api/alembic
```

Match every changed runtime path to `files` or `already_live_verify_only`; review a newly added import, deletion, migration or dependency before packaging it. Do not silently drop it. Upload the archive to the **selected SHA stage**. Record its SHA-256 locally and on the server. `git get-tar-commit-id < payload.tar` must equal the release SHA. Check the archive member list against the exact allowlist (ignore directory entries); extract under `STAGE/payload` only.

## Cutover and rollback — separate authorization, not performed during staging

1. Recheck `find apps -newer /tmp/_patch_quran_due.py -type f` and the relevant component markers against the baseline. For every API path compare `git hash-object --no-filters /www/madrasti/<path>` to the old blob in the manifest, or assert nonexistence for null. For the Quran paths also require `git rev-parse "$sha:<path>"` **in the release repository** to match. Verify the Hub live input-tree digest and `READY` output digest using the same `inventory`, `public_output` and `tree_digest` in the committed staging helper. Preserve any newly detected drift before overwriting it. Check the selected stage and both live trees are on the same filesystem.
2. Keep the prior Hub drawer, per-file presence/mode/hash for API scripts, current `.output`, API application tree and existing DB/media backups. For an atomic API code switch, make a **stage-only reflink or ordinary copy** of `apps/api/app` (`cp -a --reflink=auto`, **not** hard links). Overlay only allowlisted `apps/api/app/**` files from the SHA archive on that copy. Verify a recursive before/after manifest shows no unauthorised changed/missing paths; exclude Python caches when comparing. No API media/config resides in the exchanged `app` directory. Put the two approved operator scripts in stage; they can be installed from the same commit separately and must not run implicitly.
3. Use a short coordinated window if no client may observe mixed API/Hub versions: stop `madrasti-hub` and `madrasti-api` before either exchange. Linux `renameat2(AT_FDCWD, a, AT_FDCWD, b, RENAME_EXCHANGE)` is available on this filesystem. Exchange the staged API application directory with `/www/madrasti/apps/api/app`, and `STAGE/hub/.output` with `/www/madrasti/apps/hub/.output`. Each exchange is atomic; the previous tree remains at the staging pathname. There is **no** single transactional rename across both services. Journal each successful exchange, and undo only completed operations if another fails.
4. Install just the SHA drawer source and operator scripts with temporary files on their own destination filesystem and `os.replace`/`mv -T`; preserve the old modes/owners and prior files. Do **not** move `apps/hub/dist/downloads`, private storage, nginx or the environment. Start `madrasti-api` first: GET `http://127.0.0.1:8010/api/v1/health` must be 200. Unauthenticated GETs to `/api/v1/modules/{classroom/sessions/live,learning/mobile/agenda,ops/account/documents/student}` must now require authentication, not return 404. Start `madrasti-hub` and check `http://127.0.0.1:8012/`, external `/health`, the dashboard, one lesson, H5P JS, and an old client chunk. Check the new document download with an authorized account and an unrelated account. Health should use the targeted routes; `/openapi.json` already returned 500 before this release.
5. Once both services pass, record the SHA, before/after hashes, exact stage/backup paths and UTC time in a **durable component-specific marker**. Run the document migration dry-run per `docs/MOBILE_ACCOUNT_STORAGE_ROLLOUT.md`; applying it or seeding demo data is a separate operational step. No APK belongs in this exchange.
6. On failure, stop the affected services, exchange only successfully switched directories back, restore the original drawer and scripts (remove newly introduced **script paths only** if their old manifest was null), start API then Hub, and repeat the baseline health/probes. Leave additive DB tables/rows, uploads and private media intact. If documents have already migrated, restoring an old reader is not a complete document rollback: keep the compatible private reader or roll forward. Never make files public to simulate a rollback.
