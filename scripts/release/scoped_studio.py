"""Prepare Learning Studio releases on production's filesystem. No activation or service/DB writes.

python scripts/release/scoped_studio.py --control
python scripts/release/scoped_studio.py --preview
python scripts/release/scoped_studio.py --sha <approved-commit>
"""
import argparse
import base64
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import zlib

ROOT = Path("/www/madrasti")
HERE = "scripts/release/"
SELF = HERE + "scoped_studio.py"
SHARED = HERE + "scoped_hub.py"
MANIFEST = HERE + "studio-scope-20261208.json"
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "qusay@voxbulk.com"]


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def api_inventory(root):
    out = {}
    for p in root.rglob("*"):
        if "__pycache__" in p.parts or p.suffix == ".pyc":
            continue
        require(not p.is_symlink(), "unexpected API symlink: "+str(p))
        if p.is_file():
            out[p.relative_to(root).as_posix()] = sha(p.read_bytes())
    return out


def dump(path, obj):
    path.write_text(json.dumps(obj, indent=2, sort_keys=True)+"\n")


def copy_checked(source, dest, required):
    require(not source.is_symlink(), "source symlink: "+str(source))
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, dest)
    require(sha(dest.read_bytes()) == required, "source changed during copy: "+str(source))


def exchange(a, b):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(-100, os.fsencode(a), -100, os.fsencode(b), 2):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def routes(api):
    # Import from the isolated copy. No FastAPI lifespan: startup runs DB migrations.
    code = (
        "import sys,json; sys.path.insert(0,sys.argv[1]); "
        "import app.modules.study as study; from fastapi import APIRouter; "
        "from pathlib import Path; assert Path(study.__file__).resolve().is_relative_to(Path(sys.argv[1])); "
        "router=APIRouter(); study.register(router); "
        "print(json.dumps(sorted((r.path,sorted(r.methods)) for r in router.routes)))"
    )
    run = subprocess.check_output([ROOT/"apps/api/.venv/bin/python", "-B", "-c", code, str(api.parent)],
                                  cwd=ROOT/"apps/api", text=True)
    return {(path, method) for path, methods in json.loads(run.splitlines()[-1]) for method in methods}


def remote(shared, m, mode, payload, probe, ui_test):
    os.umask(0o077)
    inv, tree, output = (shared[n] for n in ("inventory", "tree_digest", "public_output"))
    build, smoke = shared["build"], shared["smoke"]
    live = ROOT/"apps/hub"
    api = ROOT/"apps/api/app"
    marker = ROOT/"_deploy_backups/last-api-hub-deploy.json"
    before_hub = inv(live)
    before_api = api_inventory(api)
    require(tree(before_hub) == m["hub_inputs"] and tree(before_api) == m["api_inputs"],
            "live sources no longer match baseline: reconcile before rebuilding")
    require(tree(output(live/".output")) == m["hub_output"], "live SSR baseline drift")
    require(json.loads(marker.read_bytes())["sha"] == m["base"], "last release changed")
    for k in ("npm", "node"):
        require(subprocess.check_output([k, "-v"],text=True).strip() == m[k], k+" toolchain changed")
    stage = Path(tempfile.mkdtemp(dir=ROOT/"_release_staging", prefix="studio-"+mode[:12]+"-"))
    print("STAGE", stage, flush=True)
    changed = subprocess.check_output(["find", "apps", "-newer", str(marker), "-type", "f"],cwd=ROOT,text=True)
    (stage/"newer-files.txt").write_text(changed)
    for n in changed.splitlines():
        require(any(n.startswith(prefix) for prefix in ("apps/api/uploads/", "apps/api/var/", "apps/hub/dist/downloads/")),
                "new runtime/source/output since marker: "+n)
    hub = stage/"hub"
    candidate_api = stage/"api/app"
    rollback = stage/"rollback"
    prev_hub = rollback/"hub"
    # Keep the byte-identical old output. Rehearse cutover and recovery using only stage directories.
    shutil.copytree(live/".output", prev_hub/".output")
    for n, h in before_hub.items():
        copy_checked(live/n, hub/n, h)
    for n,h in before_api.items():
        # Backups/misc. in the server app are part of the drift gate; don't ship them in a new app.
        if n.endswith(".py") and ".bak" not in n:
            copy_checked(api/n, candidate_api/n, h)
    dump(stage/"hub-inputs.json", before_hub)
    dump(stage/"api-inputs.json", before_api)
    env = {"HOME": str(Path.home()), "PATH": os.environ["PATH"], "TZ":"UTC", "LANG":"C.UTF-8",
           "CI":"true", "NITRO_PRESET":"node-server"}
    with (stage/"install.log").open("wb") as log:
        subprocess.run(["npm","ci","--include=dev","--no-audit","--no-fund"],cwd=hub,env=env,
                       stdout=log,stderr=subprocess.STDOUT,check=True)
    def deps(path):
        return {k:[v.get("version"),v.get("integrity")] for k,v in json.loads(path.read_bytes())["packages"].items() if k}
    require(deps(hub/"node_modules/.package-lock.json") == deps(live/"node_modules/.package-lock.json"),"dependency drift")
    build(hub,stage,"control",env,m["legacy_tailwind_tokens"])
    control = output(hub/".output/public")
    serving = output(live/".output/public")
    require(tree(control) == m["control_public"] and inv(hub) == before_hub, "control does not reproduce active client")
    require(all(serving.get(n) == h for n,h in control.items()), "a control asset does not match live bytes")
    legacy = serving.keys()-control.keys()
    require(len(legacy) == m["legacy_chunks"] and all(n.startswith("assets/") for n in legacy), "unexpected legacy chunks")
    before_routes = routes(candidate_api)
    require(tree(output(prev_hub/".output")) == m["hub_output"],"incomplete rollback copy")
    def stage_smoke(folder, chunks):
        smoke(folder,stage,env,chunks,extra_paths=tuple(
            (p, "text/html") for p in ("/study/creation/lessons","/study/creation/review","/study/creation/publishing",
                                         "/study/lesson/1?preview=1&from=publishing&queue=approved")))
    stage_smoke(prev_hub, {n:serving[n] for n in legacy})
    audit = {"release":mode,"baseline_hub":tree(before_hub),"baseline_api":tree(before_api),
             "baseline_output":m["hub_output"],"control_public":tree(control),"legacy_chunks":len(legacy)}
    if mode == "control":
        dump(stage/"CONTROL.json", audit)
        print(json.dumps(audit), flush=True)
        return
    expected_hub = before_hub.copy()
    old_api_sources = api_inventory(candidate_api)
    expected_api = old_api_sources.copy()
    hashes = {}
    for n, (old, encoded) in payload.items():
        require(n in m["source"] and (n.startswith("apps/hub/src/") or n.startswith("apps/api/app/")),"unexpected payload "+n)
        src = ROOT/n
        require(old == (sha(src.read_bytes()) if src.is_file() else None) and not src.is_symlink(), "preimage mismatch "+n)
        data = base64.b64decode(encoded, validate=True)
        if old is not None:
            copy_checked(src, rollback/"files"/n, old)
        api_path = n.startswith("apps/api/app/")
        rel = n.removeprefix("apps/api/app/" if api_path else "apps/hub/")
        dest = (candidate_api if api_path else hub)/rel
        require(data and (old is None or sha(data)!=old), "empty or unchanged payload: "+n)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        if api_path:
            compile(data,n,"exec")
        (expected_api if api_path else expected_hub)[rel] = sha(data)
        hashes[n] = {"before":old,"after":sha(data)}
        artifact = stage/"payload"/n
        artifact.parent.mkdir(parents=True, exist_ok=True)
        artifact.write_bytes(data)
    require(inv(hub) == expected_hub and api_inventory(candidate_api) == expected_api, "unscoped candidate inputs")
    # Test the composed serving source with the committed UI fixtures, without including
    # the test in the Tailwind scanner, release payload, or serving source tree.
    test=hub/"src/test/studio-review.test.tsx"
    require(not test.exists(), "unexpected pre-existing Studio test on serving baseline")
    test.write_text(ui_test,encoding="utf-8")
    try:
        with (stage/"studio-ui-fixtures.log").open("wb") as stream:
            res=subprocess.run([hub/"node_modules/.bin/vitest","run",test.relative_to(hub).as_posix()],cwd=hub,env=env,
                               stdout=stream,stderr=subprocess.STDOUT)
        require(res.returncode==0, f"staged UI fixture tests failed: {stage}/studio-ui-fixtures.log")
    finally:
        test.unlink()
    after_routes = routes(candidate_api)
    require(before_routes <= after_routes, "candidate dropped active routes: "+repr(before_routes-after_routes))
    require(("/studio/lesson-queue","GET") in after_routes and ("/lessons/{lesson_id}/review-comments","POST") in after_routes,
            "release is missing a Studio route")
    measured = json.loads(subprocess.check_output([ROOT/"apps/api/.venv/bin/python","-B","-",str(candidate_api.parent)],
                                                input=probe,cwd=ROOT/"apps/api",text=True).splitlines()[-1])
    build(hub,stage,"candidate",env,m["legacy_tailwind_tokens"])
    after = output(hub/".output/public")
    require(any(b"/review-comments" in p.read_bytes() for p in (hub/".output/public/assets").glob("*.js")),
            "Studio comments missing from candidate client")
    require(all(after.get(n)==h for n,h in serving.items() if not n.startswith("assets/")), "static public assets changed")
    retained = {}
    for n,h in serving.items():
        if n in after:
            require(after[n]==h, "fingerprint collision "+n)
        else:
            copy_checked(live/".output/public"/n,hub/"public"/n,h)
            retained[n]=h
    if retained:
        build(hub,stage,"compatibility",env,m["legacy_tailwind_tokens"])
        for n in retained:
            (hub/"public"/n).unlink()
    require(output(hub/".output/public") == {**after,**retained}, "compatibility output differs")
    require(inv(hub) == expected_hub, "candidate build mutated source")
    final_tree = tree(output(hub/".output"))
    # Exercise the actual exchange primitive both directions. Baseline/candidate copies only.
    exchange(hub/".output",prev_hub/".output")
    try:
        require(tree(output(hub/".output")) == m["hub_output"], "rollback output hash after exchange")
        stage_smoke(hub, {n:serving[n] for n in legacy})
    finally:
        exchange(hub/".output",prev_hub/".output")
    require(tree(output(hub/".output")) == final_tree,"candidate not restored after rehearsal")
    stage_smoke(hub,retained)
    # Rehearse *source* rollback using real preimage bytes, including removal of candidate-only paths.
    for n,h in hashes.items():
        if n.startswith("apps/api/app/"):
            path = candidate_api/n.removeprefix("apps/api/app/")
        else:
            path = hub/n.removeprefix("apps/hub/")
        if h["before"] is None:
            path.unlink()
        else:
            copy_checked(rollback/"files"/n,path,h["before"])
    require(inv(hub)==before_hub and api_inventory(candidate_api)==old_api_sources and routes(candidate_api)==before_routes,
            "source rollback failed")
    for n,h in hashes.items():
        path = candidate_api/n.removeprefix("apps/api/app/") if n.startswith("apps/api/app/") else hub/n.removeprefix("apps/hub/")
        copy_checked(stage/"payload"/n,path,h["after"])
    require(api_inventory(candidate_api)==expected_api and inv(hub)==expected_hub, "candidate source restore failed")
    require(inv(live)==before_hub and api_inventory(api)==before_api and tree(output(live/".output"))==m["hub_output"],
            "serving app changed while staging")
    audit.update({"files":hashes,"candidate_hub":tree(expected_hub),"candidate_output":final_tree,
                  "retained_chunks":len(retained),"added_api_routes":sorted(after_routes-before_routes),"readonly_probe":measured,
                  "rollback":"stage-only exchange and old SSR HTTP, source restore and route equality verified"})
    dump(stage/"READY.json",audit)
    print(json.dumps(audit,indent=2),flush=True)


def compose(m,n,origin,read,git):
    feature=read(n)
    old=git("show",m[origin]+":"+n) if origin != "new" else None
    if origin not in ("new","base"):
        base=git("show",m["base"]+":"+n)
        if n=="apps/hub/src/routes/study.lesson.$id.tsx":
            # Use the same committed projection for staging and cutover checks. It proves
            # that applying the transformation to the approved base exactly equals feature.
            player={}
            exec(read(HERE+"studio_player.py"),player)
            return old,player["compose_player"](base,old,feature)
        # Apply the approved Studio changes on top of the exact committed live version.
        with tempfile.TemporaryDirectory() as t:
            paths=[Path(t)/s for s in ("live","base","feature")]
            for p,b in zip(paths,(old,base,feature)):
                p.write_bytes(b)
            result=subprocess.run(["git","merge-file","-p",*paths],capture_output=True)
            require(result.returncode==0,"composition conflict: "+n)
            feature=result.stdout
    return old, feature


def local():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--control",action="store_true")
    mode.add_argument("--preview",action="store_true")
    mode.add_argument("--sha")
    a = parser.parse_args()
    repo = Path(__file__).resolve().parents[2]
    def git(*args):
        return subprocess.check_output(["git","-C",str(repo),*args])
    if a.sha:
        require(re.fullmatch(r"[a-f0-9]{40}",a.sha), "expected full approved SHA")
        refs=git("ls-remote","origin","refs/heads/main","refs/heads/feat/arabic-library-run-01").splitlines()
        require(len(refs)==2 and all(r.split()[0].decode()==a.sha for r in refs), "approved branch and main must match SHA")
    def read(n):
        return git("show",a.sha+":"+n) if a.sha else (repo/n).read_bytes().replace(b"\r\n",b"\n")
    if a.sha:
        require((repo/SELF).read_bytes().replace(b"\r\n",b"\n")==read(SELF),"run the staging driver from the release SHA")
    m=json.loads(read(MANIFEST))
    release=a.sha or ("control" if a.control else "preview")
    data={}
    if not a.control:
        tracked=set(git("diff","--name-only",m["base"],*([a.sha] if a.sha else []),"--","apps/api/app","apps/hub/src").decode().splitlines())
        if not a.sha:
            tracked.update(git("ls-files","--others","--exclude-standard","--","apps/api/app","apps/hub/src").decode().splitlines())
        runtime={n for n in tracked if not n.startswith("apps/hub/src/test/") and not re.search(r"\.test\.[^.]+$",n)}
        require(runtime == set(m["source"]), "allowlist != release runtime paths: "+repr(sorted(runtime ^ set(m["source"]))))
        for n,origin in m["source"].items():
            require(n in runtime and not Path(n).is_absolute() and ".." not in Path(n).parts,"bad path")
            old,feature=compose(m,n,origin,read,git)
            data[n]=[sha(old) if old is not None else None,base64.b64encode(feature).decode()]
    def embedded(n):
        return repr(read(n).decode())
    script=("import json,zlib,base64\nshared={'__name__':'shared'}\nexec("+embedded(SHARED)+",shared)\n"
            "worker={'__name__':'worker'}\nexec("+embedded(SELF)+",worker)\n"
            "worker['remote'](shared,"+repr(m)+","+repr(release)+",json.loads(zlib.decompress(base64.b64decode("
            +repr(base64.b64encode(zlib.compress(json.dumps(data).encode(),9)).decode())+"))),"
            +embedded(HERE+"read_only_studio_probe.py")+","+("''" if a.control else embedded("apps/hub/src/test/studio-review.test.tsx"))+")\n")
    subprocess.run(SSH+["cd /www/madrasti && python3 -"],input=script.encode(),check=True)


if __name__ == "__main__":
    local()
