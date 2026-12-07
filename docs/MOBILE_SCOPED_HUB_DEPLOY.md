# Mobile fixes: API and Hub cutover

The old Hub drawer opens a plain link. Its access token is in browser local storage; the API accepts an Authorization bearer header, not a navigation cookie. The release therefore needs the new drawer; do not make private documents public or put tokens in URLs.

## What was proven before commit

- `scripts/release/scoped-hub-20261207.json` pins 1,338 live build inputs by aggregate SHA-256, with historical Git sources, six approved-but-absent files, and hashes for 33 differing/additional public artifacts. Each stage also contains the full path/hash inventory and a reproducible `baseline-inputs.tgz`. Node 22.23.4, npm 10.9.9, the package lock and the actually installed dependency versions/integrities were checked. The Hub has no import of the shared mobile locale packages.
- A control build with the **unchanged** live drawer reproduced all 175 serving client bundles and 999 other public files by exact filename and SHA-256. Two Tailwind utilities historically discovered in `.bak` files are supplied as a temporary scanner hint, without copying those backups. Only the drawer differs in the candidate input inventory. Previous chunk URLs were included before Nitro compiled its public-asset manifest; all 59 retained chunks were fetched and hash-checked from the staged SSR process.
- The candidate served `/`, `/dashboard`, `/study`, `/study/lesson/1`, and the pilot H5P presentation JS. Last verified **preview only**: `/www/madrasti/_release_staging/hub-preview-_xua93ud/READY.json`. Its output must **not** be promoted. This smoke checks routing and compiled drawer code; it is not an authenticated user download test.
- `scripts/release/scoped-api-20261207.json` lists production preimages (raw Git blob IDs; `null` means absent) for the API/service sources and two operational scripts. The two recovered Quran files are **verify only**: the release includes their source; production already has those exact bytes. No study module changes are part of this rollout.

## Prepare from the approved release

1. Once the final code is committed and pushed, set `$SHA` to that full 40-character approved commit. In the release worktree, confirm `git ls-remote origin refs/heads/feat/arabic-library-run-01 refs/heads/main` has that SHA on both refs. Never use the old dirty checkout or a preview stage.
2. `python scripts/release/scoped_hub.py --sha $SHA`. Record the printed stage path (`$S`) and its `READY.json`. The helper obtains its own code, manifest and drawer from that commit, checks the remote approved head, refuses changed live inputs, performs isolated control/candidate/compatibility builds and localhost smoke, and **never activates**. Keep the stage on the same filesystem as `apps/hub/.output`.
3. Package only committed API files, the drawer and the manifests via Git. In PowerShell:

```powershell
$m = (git show "${SHA}:scripts/release/scoped-api-20261207.json" | Out-String | ConvertFrom-Json)
$files = @($m.files.psobject.Properties.Name) + @($m.already_live_verify_only.psobject.Properties.Name)
$runtime = @(git diff --name-only $m.base $SHA -- apps/api/app)
if ($runtime | Where-Object { $_ -notin $files }) { throw 'New API runtime path: review/add its live preimage first' }
$paths = $files + @('apps/hub/src/components/dash/AdminTutorDrawer.tsx','scripts/release/scoped-api-20261207.json','scripts/release/scoped-hub-20261207.json','scripts/release/scoped_hub.py')
$pkg = Join-Path $env:TEMP "madrasti-scoped-$SHA.tar"
git archive --format=tar --output=$pkg $SHA -- @paths
if ($LASTEXITCODE) { throw 'archive failed' }
scp -o BatchMode=yes $pkg "qusay@voxbulk.com:${S}/source.tar"
```

4. On `qusay@voxbulk.com` from `/www/madrasti`, set `S` to that absolute stage and `SHA` to the approved commit. In one shell, acquire `exec 9>_release_staging/mobile-cutover.lock; flock -x 9`. Confirm `[ "$(git get-tar-commit-id < "$S/source.tar")" = "$SHA" ]`, create `$S/release`, extract `source.tar` there, and run the following preflight. It makes rollback copies **in the stage** but does not touch serving files:

```bash
mkdir -m 700 "$S/release" && tar -xf "$S/source.tar" -C "$S/release"
python3 - "$S" "$SHA" <<'PY'
import hashlib, json, pathlib, shutil, sys
from runpy import run_path
s=pathlib.Path(sys.argv[1]); rel=s/'release'; old=s/'rollback'
ready=json.loads((s/'READY.json').read_bytes()); assert ready['release']==sys.argv[2] and ready['release']!='preview'
h=run_path(str(rel/'scripts/release/scoped_hub.py')); live=pathlib.Path('apps/hub')
assert h['tree_digest'](h['inventory'](live))==ready['baseline_inputs']
assert h['tree_digest'](h['public_output'](s/'hub/.output'))==ready['output_tree_sha256']
m=json.loads((rel/'scripts/release/scoped-api-20261207.json').read_bytes())
def gitid(p):
    b=p.read_bytes(); return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
for n, expected in {**m['files'], **m['already_live_verify_only']}.items():
    p=pathlib.Path(n); assert not p.is_symlink() and (gitid(p) if p.exists() else None)==expected,n
    data=(rel/n).read_bytes(); compile(data,n,'exec')
    if n in m['already_live_verify_only']: assert gitid(rel/n)==expected,n
drawer='apps/hub/'+h['DRAWER']; assert h['digest']((rel/drawer).read_bytes())==ready['drawer_sha256']
old.mkdir(mode=0o700)
for n in [*m['files'],drawer]:
    p=pathlib.Path(n)
    if p.exists(): (old/n).parent.mkdir(parents=True,exist_ok=True); shutil.copy2(p,old/n)
(s/'activate-paths').write_text('\n'.join([*m['files'],drawer])+'\n')
PY
```

5. Also rerun the `find apps -newer /tmp/_patch_quran_due.py` and `find apps -newer /tmp/hub-build-en.log` checks; reconcile any newly changed source before overwriting it. The preflight uses content hashes as well, because timestamps can be preserved by copying. Check a current DB/media backup before any migration. No Compose change is applied on this systemd host.

## Authorized activation and rollback

These are later **activation** steps, not part of staging. The two services cannot be switched by one filesystem operation. Use a short coordinated stop so neither serves a half-installed source set. Keep the lock across both activation and health checks.

1. Stop `madrasti-hub.service` and `madrasti-api.service` with `sudo -n systemctl stop` (do not stop the separate classroom or study worker). With shell `set -e`, for every path `p` in `$S/activate-paths`, `install -m 0644 "$S/release/$p" "$p.mobile-release-new"` then `mv -fT "$p.mobile-release-new" "$p"`. Only these paths are installed: no private data, `.env`, `.venv`, mobile APKs, or unrelated study source. If anything fails, follow rollback below before starting services.
2. Exchange `$S/hub/.output` with `/www/madrasti/apps/hub/.output` in one same-filesystem operation, **after** confirming both are directories and the stage output still matches READY. Linux supports `renameat2(RENAME_EXCHANGE)`:

```bash
python3 - "$S/hub/.output" /www/madrasti/apps/hub/.output <<'PY'
import ctypes, os, sys
a,b=map(os.fsencode,sys.argv[1:]); libc=ctypes.CDLL(None,use_errno=True)
if libc.renameat2(-100,a,-100,b,2): raise OSError(ctypes.get_errno(),os.strerror(ctypes.get_errno()))
PY
```

   Once exchanged, **the old SSR output is in `$S/hub/.output`**. Do not remove it. Start `madrasti-api.service` then `madrasti-hub.service`. API health is `GET http://127.0.0.1:8010/api/v1/health`, Hub is `GET http://127.0.0.1:8012/`. Public `/health` should return 200. Unauthenticated `/api/v1/modules/ops/account/documents/student`, `/api/v1/modules/learning/mobile/agenda` and `/api/v1/modules/classroom/sessions/live` should require authentication. `/openapi.json` already returned 500 before this release and is not the health probe.
3. Verify with scoped accounts: private tutor document download succeeds for its authorized reviewer, an unrelated account is denied, and the admin drawer still opens legacy external links without sending a bearer. Check a student/teacher session and single-occurrence tutor cancellation, the study lesson player and H5P JS. Verify both existing `/downloads/madrasti-latest.apk` and `/uploads/mobile/madrasti-latest.apk` independently before any separate APK publication. Run the document migration dry-run and the authorized idempotent demo workflow as separate steps (see `MOBILE_ACCOUNT_STORAGE_ROLLOUT.md`). Preserve `apps/api/uploads`, `apps/api/var` and the DB. Record SHA, UTC activation time and both component manifests once verified.
4. **Rollback before exchange:** with services stopped, restore each existing preimage from `$S/rollback/$p` using the same temp-file/rename method; if no preimage exists, remove only that newly installed manifest path. Restart API and Hub.
5. **Rollback after exchange:** stop both services, verify the live Hub is the recorded candidate by its output-tree digest and that the staged old output exists. Run the same directory-exchange command exactly once to put the old Hub back; restore the allowlisted sources as above, restart and repeat health probes. Do not drop `account_documents`, revert unrelated source, or expose private bytes to undo a DB/data migration.
