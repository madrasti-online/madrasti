"""Build/test the private tutor-document drawer without replacing unrelated live Hub code.

Run locally with --preview, or --sha <pushed-approved-sha>. Never swaps production.
The same file runs the remote staging worker through SSH standard input (no agent needed).
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

SELF = "scripts/release/scoped_hub.py"
MANIFEST = "scripts/release/scoped-hub-20261207.json"
DRAWER = "src/components/dash/AdminTutorDrawer.tsx"
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "qusay@voxbulk.com"]
LIVE = Path("/www/madrasti/apps/hub")
STAGING = Path("/www/madrasti/_release_staging")
ROOT_FILES = (".env", ".env.production", ".gitignore", ".prettierignore", ".prettierrc", "AGENTS.md", "README.md",
              "bun.lock", "bunfig.toml", "components.json", "drizzle.config.ts", "eslint.config.js", "package.json",
              "package-lock.json", "roadmap.md", "tsconfig.json", "vite.config.ts", "vitest.config.ts")
ROOT_DIRS = ("src", "public", ".lovable", "drizzle", "supabase")


def fail_if(bad, message):
    if bad:
        raise RuntimeError(message)


def digest(b):
    return hashlib.sha256(b).hexdigest()


def tree_digest(members):
    return digest("".join(f"{h}  {n}\n" for n, h in sorted(members.items())).encode())


def inventory(root):
    paths = [root / n for n in ROOT_FILES]
    for d in ROOT_DIRS:
        base = root / d
        fail_if(not base.is_dir() or base.is_symlink(), f"unexpected directory: {d}")
        for p in base.rglob("*"):
            fail_if(p.is_symlink(), f"unexpected input symlink: {p.relative_to(root)}")
            if p.is_file() and not re.search(r"\.bak(?:[._-]|$)|(?:\.orig|\.rej|~)$", p.name, re.I):
                paths.append(p)
    for unpinned in [".env.local", ".env.production.local", ".npmrc", "postcss.config.js", "postcss.config.cjs",
                     "postcss.config.mjs", "tailwind.config.js", "tailwind.config.ts", "app.config.ts", "nitro.config.ts"]:
        fail_if((root / unpinned).exists(), f"new build input {unpinned}: reconcile before building")
    for n in (".env", ".env.production"):
        keys = {line.partition("=")[0].strip() for line in (root/n).read_text().splitlines()
                if line.strip() and not line.lstrip().startswith("#")}
        fail_if(keys - {"VITE_API_URL", "VITE_CLASSROOM_URL", "VITE_ALLOW_DEMO_LOGIN"}, "unexpected Hub environment key")
    fail_if(any(p.is_symlink() for p in paths), "symlink in Hub build inputs")
    return {p.relative_to(root).as_posix(): digest(p.read_bytes()) for p in paths}


def public_output(folder):
    return {p.relative_to(folder).as_posix(): digest(p.read_bytes()) for p in folder.rglob("*") if p.is_file()}


def build(hub, stage, label, env, css_tokens):
    log = stage / f"build-{label}.log"
    # styles.css has @source "../src", so a hint in the project root is not scanned.
    hint = hub/"src/scoped-tailwind-input.html"
    with hint.open("x", encoding="ascii") as f:
        f.write('<p class="'+" ".join(css_tokens)+'"></p>\n')
    try:
        with log.open("wb") as stream:
            result = subprocess.run(["npm", "run", "build"], cwd=hub, env=env, stdout=stream, stderr=subprocess.STDOUT)
    finally:
        hint.unlink()
    fail_if(result.returncode, f"{label} build failed: {log}")
    fail_if(not (hub/".output/server/index.mjs").is_file(), "not a Nitro node-server output")


def smoke(hub, stage, env, retained, extra_paths=()):
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = str(s.getsockname()[1])
    url = f"http://127.0.0.1:{port}"
    with (stage/"smoke.log").open("wb") as log:
        proc = subprocess.Popen(["node", ".output/server/index.mjs"], cwd=hub,
                                env=dict(env, HOST="127.0.0.1", PORT=port, NITRO_HOST="127.0.0.1", NITRO_PORT=port),
                                stdout=log, stderr=subprocess.STDOUT)
        try:
            for attempt in range(60):
                if proc.poll() is not None:
                    raise RuntimeError("staged SSR terminated")
                try:
                    with urllib.request.urlopen(url+"/", timeout=5) as r:
                        if r.status == 200 and b"<html" in r.read():
                            break
                except OSError:
                    pass
                time.sleep(.25)
            else:
                raise RuntimeError("staged SSR failed homepage smoke")
            for path, mime in [("/dashboard", "text/html"), ("/study", "text/html"), ("/study/lesson/1", "text/html"),
                               ("/h5p-content/pilot-letter-ba/H5P.CoursePresentation-1.26/dist/h5p-course-presentation.js", "javascript"),
                               *extra_paths]:
                with urllib.request.urlopen(url+path, timeout=10) as r:
                    fail_if(r.status != 200 or mime not in r.headers.get("Content-Type","") or not r.read(64),
                            f"staged HTTP smoke failed: {path}")
            for name, h in retained.items():
                with urllib.request.urlopen(url+"/"+name, timeout=10) as r:
                    fail_if(r.status != 200 or digest(r.read()) != h, "retained chunk not served: "+name)
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=8)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()


def prepare_remote(manifest, source, release):
    os.umask(0o077)
    expected = manifest["live_tree_sha256"]
    inputs = inventory(LIVE)
    fail_if(tree_digest(inputs) != expected, "source/config drift: capture and reconcile changes; no files replaced")
    fail_if(inputs[DRAWER] != manifest["live_drawer_sha256"], "drawer source drift")
    for key, command in [("node", ["node","-v"]), ("npm", ["npm","-v"])]:
        fail_if(subprocess.check_output(command,text=True).strip() != manifest[key], key+" toolchain changed")
    STAGING.mkdir(exist_ok=True, mode=0o700)
    stage = Path(tempfile.mkdtemp(prefix="hub-"+release[:12]+"-", dir=STAGING))
    print("STAGE",stage,flush=True)
    hub = stage/"hub"
    hub.mkdir()
    # Keep an immutable pre-change recovery input (no dependency cache, runtime data, or backups).
    archive = stage/"baseline-inputs.tgz"
    with archive.open("xb") as file, gzip.GzipFile(fileobj=file, mode="wb",mtime=0) as zipped:
        with tarfile.open(fileobj=zipped,mode="w|") as t:
            for n in sorted(inputs):
                dest = hub/n
                dest.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(LIVE/n, dest)
                fail_if(digest(dest.read_bytes()) != inputs[n], "input changed during snapshot: "+n)
                info=tarfile.TarInfo(n)
                info.mode=0o600 if n.startswith(".env") else 0o644
                info.size=dest.stat().st_size
                with dest.open("rb") as f:
                    t.addfile(info,f)
    (stage/"input-hashes.json").write_text(json.dumps(inputs,sort_keys=True,indent=2))
    env = {"HOME":str(Path.home()), "PATH":os.environ["PATH"], "TZ":"UTC", "LANG":"C.UTF-8",
           "CI":"true", "NITRO_PRESET":"node-server"}
    # Use independent installed modules; build tools must never write the live Vite cache.
    # The published package-lock is the dependency source, not a mutable live node_modules tree.
    with (stage/"install.log").open("wb") as log:
        r=subprocess.run(["npm","ci","--include=dev","--no-audit","--no-fund"],cwd=hub,env=env,stdout=log,stderr=subprocess.STDOUT)
    fail_if(r.returncode, f"npm ci failed: {stage}/install.log")
    installed=json.loads((hub/"node_modules/.package-lock.json").read_bytes())["packages"]
    actual=json.loads((LIVE/"node_modules/.package-lock.json").read_bytes())["packages"]
    def deps(pkgs):
        return {k:[v.get("version"),v.get("integrity")] for k,v in pkgs.items() if k}
    fail_if(deps(installed)!=deps(actual), "installed packages differ from running build dependency inventory")
    before_route=digest((hub/"src/routeTree.gen.ts").read_bytes())
    build(hub,stage,"control",env,manifest["legacy_tailwind_tokens"])
    fail_if(before_route != digest((hub/"src/routeTree.gen.ts").read_bytes()),"control changed router tree")
    control=public_output(hub/".output/public")
    retained={n:h for n,h in inputs.items() if n.startswith("public/")}
    for n,h in retained.items():
        fail_if(control.get(n[7:]) != h, "control omitted public artifact: "+n)
    live_public=public_output(LIVE/".output/public")
    live_static={n:h for n,h in live_public.items() if not n.startswith("assets/")}
    fail_if(any(control.get(n)!=h for n,h in live_static.items()), "control cannot reproduce served static files")
    # The bundler hashes recursive imports; files that drew a different hash are not necessarily changed features.
    stable_assets={n:h for n,h in control.items() if n.startswith("assets/") and h==live_public.get(n)}
    fail_if(control != live_public, "control client does not reproduce all serving asset bytes and names")
    (hub/DRAWER).write_bytes(source)
    final_inputs=inventory(hub)
    fail_if({n for n in inputs.keys() | final_inputs.keys() if inputs.get(n) != final_inputs.get(n)}!={DRAWER},
            "candidate has changes other than the drawer")
    build(hub,stage,"candidate",env,manifest["legacy_tailwind_tokens"])
    fail_if(final_inputs!=inventory(hub), "candidate build mutated its inputs")
    after=public_output(hub/".output/public")
    fail_if(any(after.get(n)!=h for n,h in live_static.items()), "candidate changed an unrelated served asset")
    js=hub/".output/public/assets"
    fail_if(not any(b"Download failed (" in p.read_bytes() and b"/api/v1/modules/ops/tutor/documents/" in p.read_bytes()
                    for p in js.glob("*.js")), "authenticated drawer absent from client output")
    # Active tabs may lazy-load a chunk emitted by the previous release after cutover.
    retained_chunks={}
    for n,h in live_public.items():
        if not n.startswith("assets/"):
            continue
        if n in after:
            fail_if(after[n]!=h, "fingerprinted filename collision: "+n)
            continue
        # Nitro creates its public asset lookup at build time; a post-build copy is not routable.
        dest=hub/"public"/n
        src=LIVE/".output/public"/n
        fail_if(src.is_symlink() or digest(src.read_bytes())!=h,"served asset changed while staging")
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(src,dest)
        retained_chunks[n]=h
    if retained_chunks:
        try:
            build(hub,stage,"compatibility",env,manifest["legacy_tailwind_tokens"])
        finally:
            for name in retained_chunks:
                (hub/"public"/name).unlink(missing_ok=True)
        fail_if(public_output(hub/".output/public")!={**after,**retained_chunks}, "unexpected compatibility output")
    fail_if(final_inputs!=inventory(hub), "compatibility build mutated its inputs")
    smoke(hub,stage,env,retained_chunks)
    audit={"release":release,"baseline_inputs":expected,"baseline_archive_sha256":digest(archive.read_bytes()),
           "candidate_inputs":tree_digest(final_inputs),"drawer_sha256":digest(source),"candidate_public":tree_digest(after),
           "node":manifest["node"],"npm":manifest["npm"],"static_files_preserved":len(live_static),
           "unchanged_control_assets_vs_live":len(stable_assets),"live_asset_count":len(live_public)-len(live_static),
           "control_assets":sum(n.startswith("assets/") for n in control),"retained_previous_chunks":len(retained_chunks),
           "unchanged_candidate_assets_vs_control":sum(n.startswith("assets/") and h==control.get(n) for n,h in after.items()),
           "output_tree_sha256":tree_digest(public_output(hub/".output"))}
    fail_if(inventory(LIVE)!=inputs, "live source changed while staging")
    (stage/"READY.json").write_text(json.dumps(audit,indent=2)+"\n")
    print(json.dumps(audit,indent=2),flush=True)


def local():
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--preview",action="store_true",help="verify working drawer only; never promote this output")
    mode.add_argument("--sha",help="40-character commit currently on approved origin")
    args=parser.parse_args()
    repo=Path(__file__).resolve().parents[2]
    def git(*args):
        return subprocess.check_output(["git","-C",str(repo),*args])
    if args.preview:
        release="preview"
        def read(n):
            return (repo/n).read_bytes().replace(b"\r\n",b"\n")
    else:
        release=args.sha
        fail_if(not re.fullmatch(r"[a-f0-9]{40}",release),"expected a full SHA")
        fail_if(git("ls-remote","--exit-code","origin","refs/heads/feat/arabic-library-run-01").split()[0].decode()!=release,
                "SHA is not current approved remote head")
        def read(n):
            return git("show",release+":"+n)
    manifest=json.loads(read(MANIFEST))
    code=read(SELF).decode()
    worker=code.rsplit('\nif __name__ == "__main__":',1)[0]
    payload=worker+"\nprepare_remote("+repr(manifest)+","+repr(read("apps/hub/"+DRAWER))+","+repr(release)+")\n"
    subprocess.run(SSH+["cd /www/madrasti && python3 -"],input=payload.encode(),check=True)


if __name__ == "__main__":
    local()
