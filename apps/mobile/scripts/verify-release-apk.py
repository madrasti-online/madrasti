"""Validate both APK update lineages; optionally stage verified AGP outputs without overwriting."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile


APP = Path(__file__).resolve().parents[1]
PACKAGE = "online.madrasti.app"
API = "https://api.madrasti.online/api/v1"
CERT_SHA256 = "fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c"
UNIVERSAL = {"armeabi-v7a", "arm64-v8a", "x86", "x86_64"}
ARM64 = {"arm64-v8a"}


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def command(*args):
    return subprocess.check_output(args, text=True, encoding="utf-8")


def identity(tools, apk, required_abis):
    signer = tools / ("apksigner.bat" if os.name == "nt" else "apksigner")
    certs = command(signer, "verify", "--print-certs", apk)
    # Build-tools 37 says "V2 Signer:"; older versions say "Signer #1".
    digests = re.findall(r"^(?:V\d+(?:\.\d+)? )?Signer(?: #\d+)?:? certificate SHA-256 digest: ([0-9a-f]{64})$", certs, re.M)
    require(set(digests) == {CERT_SHA256}, f"Unexpected signer: {apk}")
    info = command(tools / "aapt", "dump", "badging", apk)
    line = next((line for line in info.splitlines() if line.startswith("package:")), "")
    fields = dict(re.findall(r"(\w+)='([^']*)'", line))
    require(fields.get("name") == PACKAGE, f"Unexpected Android package: {apk}")
    abis = next((set(re.findall(r"'([^']+)'", line)) for line in info.splitlines()
                 if line.startswith("native-code:")), set())
    require(abis == required_abis, f"Unexpected ABI set {sorted(abis)}: {apk}")
    min_sdk = re.search(r"^sdkVersion:'(\d+)'$", info, re.M)
    require(min_sdk, f"Missing minSdkVersion: {apk}")
    return fields["versionName"], int(fields["versionCode"]), int(min_sdk[1])


def firebase(tools, apk):
    # Read linked resources, not just the source google-services.json. Never print API keys.
    resources = command(tools / "aapt", "dump", "--values", "resources", apk)
    result = {}
    for key in ("google_app_id", "gcm_defaultSenderId", "project_id"):
        pattern = rf'^\s*resource \w+ {re.escape(PACKAGE)}:string/{key}:[^\n]*\n\s*\(string(?:8|16)?\) "([^"]+)"'
        match = re.search(pattern, resources, re.M)
        require(match, f"Missing linked Firebase resource {key}: {apk}")
        result[key] = match[1]
    return result


def verify_runtime(apk_path, abis):
    with ZipFile(apk_path) as apk:
        libs = {abi: {name.rsplit("/", 1)[-1] for name in apk.namelist()
                      if name.startswith(f"lib/{abi}/") and name.endswith(".so")} for abi in abis}
        required = {"libhermesvm.so", "libreactnative.so", "libappmodules.so", "liblkjingle_peerconnection_so.so"}
        common = next(iter(libs.values()))
        require(required <= common and all(names == common for names in libs.values()),
                f"Incomplete per-ABI native libraries: {apk_path}")
        bundle = apk.read("assets/index.android.bundle")
        require(bundle.startswith(bytes.fromhex("c61fbc03c103191f")), "Bundle is not Hermes bytecode")
        embedded = json.loads(apk.read("assets/app.config"))
        require(embedded["extra"]["apiUrl"] == API and API.encode() in bundle, "Missing release API origin")


def release_outputs(directory):
    metadata = json.loads((directory / "output-metadata.json").read_text(encoding="utf-8"))
    require(metadata["applicationId"] == PACKAGE and metadata["variantName"] == "release", "Wrong AGP variant")
    result = {}
    for element in metadata["elements"]:
        filters = element["filters"]
        if not filters:
            label = "universal"
        elif len(filters) == 1 and filters[0]["filterType"] == "ABI" and filters[0]["value"] == "arm64-v8a":
            label = "arm64"
        else:
            continue
        require(label not in result, f"Ambiguous {label} APK in output metadata")
        result[label] = directory / element["outputFile"]
    require(set(result) == {"universal", "arm64"}, "Missing universal or ARM64 standalone APK")
    return result


def stage(outputs, destination, version, code):
    require(not destination.exists(), f"Staging destination exists: {destination}")
    # Hard links do not duplicate large APKs. Only expose output/ after both hashes are ready.
    with TemporaryDirectory(dir=destination.parent) as tmp:
        ready = Path(tmp) / "ready"
        ready.mkdir()
        sums = []
        for label in ("universal", "arm64"):
            name = f"madrasti-{version}-v{code}-{label}.apk"
            os.link(outputs[label], ready / name)
            digest = hashlib.sha256()
            with (ready / name).open("rb") as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    digest.update(block)
            sums.append(f"{digest.hexdigest()}  {name}\n")
        (ready / "SHA256SUMS").write_text("".join(sums), encoding="ascii")
        ready.rename(destination)
    print(f"Verified artifacts: {destination} (public default: universal)", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--keystore", type=Path, help="verify the on-host SDK signing certificate")
    parser.add_argument("previous_universal", type=Path)
    parser.add_argument("previous_arm64", type=Path)
    parser.add_argument("--outputs", type=Path, help="directory containing release output-metadata.json")
    parser.add_argument("--stage", type=Path, help="new directory for verified versioned APKs and SHA256SUMS")
    args = parser.parse_args()
    require(not args.stage or args.outputs, "--stage requires --outputs")
    tools = Path(os.environ["ANDROID_HOME"]) / "build-tools/37.0.0"
    cfg = json.loads((APP / "app.json").read_text(encoding="utf-8"))["expo"]
    android = cfg["android"]
    require(android["package"] == PACKAGE and cfg["extra"]["apiUrl"] == API, "Wrong release app/API")
    splash = next((p[1] for p in cfg["plugins"] if isinstance(p, list) and p[0] == "expo-splash-screen"), {})
    logo = splash.get("android", {}).get("image")
    require(logo and (APP / logo).is_file(), "Missing configured Android launch image")
    services = json.loads((APP / android["googleServicesFile"]).read_text(encoding="utf-8"))
    client = next(c["client_info"] for c in services["client"]
                  if c["client_info"]["android_client_info"]["package_name"] == PACKAGE)
    expected = {"google_app_id": client["mobilesdk_app_id"],
                "gcm_defaultSenderId": services["project_info"]["project_number"],
                "project_id": services["project_info"]["project_id"]}

    if args.keystore:
        public_cert = subprocess.check_output(["keytool", "-exportcert", "-alias", "androiddebugkey",
                                               "-keystore", args.keystore, "-storepass", "android"])
        require(hashlib.sha256(public_cert).hexdigest() == CERT_SHA256, "Preserved signer does not match APK")
    min_sdks = []
    for old, abis in ((args.previous_universal, UNIVERSAL), (args.previous_arm64, ARM64)):
        name, code, min_sdk = identity(tools, old, abis)
        require(android["versionCode"] > code, f"versionCode must exceed {code}: {old}")
        require(firebase(tools, old) == expected, f"Firebase client differs from predecessor: {old}")
        min_sdks.append(min_sdk)
        print(f"Predecessor: {name} ({code}), {', '.join(sorted(abis))}; signer SHA-256: {CERT_SHA256}", flush=True)
    if not args.outputs:
        return
    outputs = release_outputs(args.outputs)
    for label, abis in (("universal", UNIVERSAL), ("arm64", ARM64)):
        apk = outputs[label]
        name, code, min_sdk = identity(tools, apk, abis)
        require((name, code) == (cfg["version"], android["versionCode"]), f"Wrong release version: {apk}")
        require(min_sdk <= min(min_sdks), f"New APK would exclude existing OS versions: {apk}")
        require(firebase(tools, apk) == expected, f"Wrong Firebase client: {apk}")
        verify_runtime(apk, abis)
        print(f"Verified {label} {name} ({code}): complete native libraries, Hermes and Firebase.")
    if args.stage:
        stage(outputs, args.stage, cfg["version"], android["versionCode"])


if __name__ == "__main__":
    main()
