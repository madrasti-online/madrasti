#!/usr/bin/env bash
# Run from a fresh commit archive staged by scripts/stage-apk-source.ps1.
set -euo pipefail
umask 077
mode=${1:-}
case "$mode" in verify|prepare|build) ;; *) echo "Usage: bash $0 verify|prepare|build [previous-arm64.apk] [previous-universal.apk]" >&2; exit 2 ;; esac

run=$(cd "$(dirname "$0")" && pwd -P)
cd "$run"
previous_arm64=${2:-/home/ubuntu/madrasti-1.0.16.apk}
previous_universal=${3:-}
key=/home/ubuntu/madrasti/apps/mobile/android/app/debug.keystore
sha256sum --quiet -c source.sha256
commit=$(git get-tar-commit-id < source.tar)
[[ "$run" == "/home/ubuntu/apk-builds/$commit-"* ]] || { echo 'Unexpected build directory.' >&2; exit 1; }
# A signer-only check must not consume the fresh tree needed for the eventual build.
work=$run
if [[ "$mode" == verify ]]; then
  work=$(mktemp -d "$run/.verify-XXXXXXXX")
  trap 'rm -rf -- "$work"' EXIT
fi
mkdir "$work/src"
tar -xf source.tar -C "$work"
mobile="$work/src/apps/mobile"
cd "$mobile"
[[ ! -e android && ! -e node_modules ]] || { echo 'Archive contains generated build inputs.' >&2; exit 1; }

export JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
export ANDROID_HOME=/home/ubuntu/android-sdk ANDROID_SDK_ROOT=/home/ubuntu/android-sdk
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
export CI=1 EXPO_NO_DOTENV=1 EXPO_NO_TELEMETRY=1
export EXPO_PUBLIC_API_URL=https://api.madrasti.online/api/v1
echo "Building inputs for $commit; Node $(node -v), npm $(npm -v)"
df -h "$run"
if [[ -z "$previous_universal" ]]; then
  # Immutable public predecessor, not a mutable "latest" alias. Pin the actual bytes inspected.
  previous_universal="$work/public-v16.apk"
  curl --fail --silent --show-error --location --retry 2 -o "$previous_universal" \
    https://madrasti.online/downloads/madrasti-1.0.15-v16.apk
  echo "58b4a16d19a952113c4dd099cd63931b071b2de676e270b7e5628ffb55f76cb3  $previous_universal" | sha256sum -c -
fi
# Both installed app populations must accept this signer. Stop before Gradle if either differs.
python3 scripts/verify-release-apk.py --keystore "$key" "$previous_universal" "$previous_arm64"
if [[ "$mode" == verify ]]; then echo "Both APK lineages and on-host signer match."; exit 0; fi

npm ci --include=dev --no-audit --no-fund
node node_modules/typescript/bin/tsc --noEmit
node node_modules/expo/bin/cli prebuild --platform android --no-install \
  --template ./node_modules/expo/template.tgz --skip-dependency-update react,react-native
cmp google-services.json android/app/google-services.json
grep -Fq 'windowSplashScreenAnimatedIcon">@drawable/splashscreen_logo' android/app/src/main/res/values/styles.xml
test -s android/app/src/main/res/drawable-mdpi/splashscreen_logo.png
grep -Fxq 'hermesEnabled=true' android/gradle.properties
if [[ "$mode" == prepare ]]; then echo "Prepared $commit; no Gradle build requested."; exit 0; fi

# Only overwrite the *generated* SDK template key, never the existing signer or its source tree.
copy="$mobile/android/app/debug.keystore"
trap 'rm -f -- "$copy"' EXIT
install -m 600 "$key" "$copy"
(
  cd android
  export CMAKE_BUILD_PARALLEL_LEVEL=2
  bash ./gradlew :app:assembleRelease --no-daemon --no-parallel --max-workers=2 \
    --init-script "$mobile/scripts/release-abi-splits.gradle" \
    '-Dorg.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8' \
    -PreactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64 -PhermesEnabled=true
)
python3 scripts/verify-release-apk.py "$previous_universal" "$previous_arm64" \
  --outputs android/app/build/outputs/apk/release --stage "$run/output"
