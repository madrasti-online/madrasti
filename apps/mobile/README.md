# Madrasti Mobile (Expo)

Native app for **parent / teacher / student**. Design source of truth: the Madrasti learning-hub phone UI. Web counterparts stay in `apps/hub`.

## API

- **Production (code target):** `https://api.madrasti.online/api/v1`
- **Today (device on LAN):** set in `.env`

```env
EXPO_PUBLIC_API_URL=http://192.168.0.197:8000/api/v1
```

PC hotspot: `http://192.168.137.1:8000/api/v1`

## Run

```bash
# terminal 1 — API (listen on all interfaces for the phone)
cd apps/api
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# terminal 2 — Expo
cd apps/mobile
npm start
```

## i18n

Shared strings: `packages/i18n/locales/en.json` and `ar.json`.

## APK builds

Build a **committed** revision on `ubuntu@51.81.92.162`. The public 1.0.15 APK
(code **16**) supports armeabi-v7a, arm64-v8a, x86 and x86_64. The dedicated
builder's 1.0.16 APK (code **17**) supports arm64-v8a only. Both have the
same package (`online.madrasti.app`), minimum Android API (24), Firebase
client and signing certificate (SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`).
The new universal APK can update **either** installation; use it for the public
download. The smaller ARM64-only APK is an alternative for ARM64 devices, not
a replacement for `madrasti-latest.apk`. A different signer cannot update these installs.

From PowerShell at the repo root, after committing all intended sources (including splash images):

```powershell
$commit = git rev-parse HEAD
$target = 'ubuntu@51.81.92.162'
$run = .\scripts\stage-apk-source.ps1 -Commit $commit
# Optional: verify both predecessor APKs and the resident key without npm or Gradle.
ssh -o BatchMode=yes $target "bash $run/build-vps-apk.sh verify"
if ($LASTEXITCODE) { throw 'Historical APK compatibility check failed' }
ssh -o BatchMode=yes $target "bash $run/build-vps-apk.sh build"
if ($LASTEXITCODE) { throw 'APK build failed' }
ssh -o BatchMode=yes $target "cd $run/output && sha256sum -c SHA256SUMS"
```

`$run` is a new `/home/ubuntu/apk-builds/<commit>-<nonce>` directory. Staging
checks the tar's SHA-256 and embedded Git commit. The builder extracts `apps/mobile`
and `packages` into `src/` immediately before use. Use `prepare` instead of `build` for just typecheck and native
config generation; stage a new directory for the actual build or a retry.
For this release the builder verifies `/home/ubuntu/madrasti-1.0.16.apk` and
downloads the versioned **public** v16 APK, pinned by SHA-256. For later
releases use `build <previous-arm64.apk> <previous-universal.apk>` with absolute
paths. `app.json` sets a common `versionCode` greater than **both** predecessors.
These are Android package updates: the preceding APK has Expo OTA disabled;
this workflow does not configure or publish an OTA update.

The builder has Node 22.23.5 / npm 10.9.9, JDK 17, Android SDK at
`/home/ubuntu/android-sdk` (platform 37.0, build-tools 37.0.0, NDK
27.1.12297006, CMake 3.22.1), and the wrapper/cache for Gradle 9.4.1.
It needs npm/Maven/Gradle dependencies in cache or network access to fetch them.
The host had 19 GiB free, 2 CPUs, 3.7 GiB RAM and 4 GiB swap when checked.
The older ARM64-only Gradle run took 15 minutes; the clean four-ABI build
will take longer. Run one build at a time; the split APKs and universal APK
share the same native compilation and Hermes bundle. A repeat does not require
deleting the old signer, APKs or Gradle cache.
It verifies the historical APK and the preserved keystore at
`/home/ubuntu/madrasti/apps/mobile/android/app/debug.keystore` before building.
Only a temporary private copy of that key is used; no keystore or Firebase
service account belongs in the source archive. `google-services.json` is the
tracked Android client configuration.

Clean prebuild uses the locked Expo SDK's own template and splash plugin.
Do not invoke `~/run-apk-build.sh` or legacy `_vps_*` helpers: those use an
old native tree and can overwrite resources, version fields or published files.
The new script never uploads or replaces an existing APK. It verifies the
signature, package/version, minimum SDK, per-ABI native libraries, Hermes
bytecode, production API URL and compiled Firebase IDs. It uses AGP metadata to
select the four-ABI universal APK and standalone ARM64 APK. Only after both
pass does `output/` appear, with both versioned files and `SHA256SUMS`.

For **1.0.17** retrieve the universal APK in a new local directory. With a
device already running either predecessor, `install -r` tests the real update
without deleting user data; do not uninstall to work around an update rejection.

```powershell
$name = 'madrasti-1.0.17-v18-universal.apk' # or madrasti-1.0.17-v18-arm64.apk for ARM64 only
$dest = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString('N')))
scp -o BatchMode=yes "${target}:$run/output/$name" $dest.FullName
if ($LASTEXITCODE) { throw 'APK download failed' }
$expected = ssh -o BatchMode=yes $target "cd $run/output && sha256sum '$name' | cut -d' ' -f1"
if ((Get-FileHash "$dest/$name").Hash -ne $expected) { throw 'APK checksum mismatch' }
adb devices -l
adb install -r "$dest/$name"
adb shell dumpsys package online.madrasti.app | Select-String 'versionCode=|versionName='
```
