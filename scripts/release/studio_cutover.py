"""Verify, activate, or roll back an already staged approved Studio release.

Verification is the default. Activation and rollback are separate, explicit operations.
Never exchanges the API application, APKs, database, uploads, environment or unrelated Hub sources.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

SELF = "scripts/release/studio_cutover.py"
STAGER = "scripts/release/scoped_studio.py"
COMMON = "scripts/release/scoped_hub.py"
MANIFEST = "scripts/release/studio-scope-20261208.json"


def must(ok,message):
    if not ok:
        raise RuntimeError(message)


def shasum(p):
    must(not p.is_symlink(),"unexpected symlink: "+str(p))
    return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None


def replace(p,b,mode):
    # Never recursively create or replace production source directories.
    fd,tmp=tempfile.mkstemp(prefix=".studio-release-",dir=p.parent)
    try:
        with os.fdopen(fd,"wb") as s:
            s.write(b)
            os.fchmod(s.fileno(),mode)
            s.flush()
            os.fsync(s.fileno())
        os.replace(tmp,p)
    finally:
        Path(tmp).unlink(missing_ok=True)


def http(url,code,retries=1):
    for i in range(retries):
        try:
            with urllib.request.urlopen(url,timeout=5) as r:
                status=r.status
        except urllib.error.HTTPError as e:
            status=e.code
        except OSError:
            status=0
        if status==code:
            return
        if i+1<retries:
            time.sleep(.35)
    raise RuntimeError(f"{url} expected {code}, got {status}")


def cutover(shared,driver,manifest,stage,sha,action,payload_digest):
    import fcntl
    root=driver["ROOT"]
    stage=Path(stage)
    must(stage.resolve()==stage and stage.parent==root/"_release_staging" and stage.name.startswith("studio-"+sha[:12]+"-"),
         "must be the SHA-specific stage, not a preview")
    lock=open(root/"_release_staging/.scoped-cutover.lock","a")
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    ready=json.loads((stage/"READY.json").read_bytes())
    paths=ready["files"]
    must(ready["release"]==sha and set(paths)==set(manifest["source"]),"unexpected release/paths")
    must(payload_digest=={p:d["after"] for p,d in paths.items()},"staged payload does not match approved commit composition")
    hub=root/"apps/hub"
    new_output=stage/"hub/.output"
    marker=root/"_deploy_backups/last-api-hub-deploy.json"
    saved_marker=stage/"prior-deploy-marker.json"
    marker_info=json.loads(marker.read_bytes())
    must(marker_info["sha"]==(sha if action=="rollback" else manifest["base"]),"deployment marker changed")
    must(new_output.stat().st_dev==(hub/".output").stat().st_dev,"different output filesystems")
    must(ready["baseline_api"]==manifest["api_inputs"] and ready["baseline_hub"]==manifest["hub_inputs"]
         and ready["baseline_output"]==manifest["hub_output"],"unexpected source baseline")
    api_in=json.loads((stage/"api-inputs.json").read_bytes())
    tree=shared["tree_digest"]
    must(tree(api_in)==manifest["api_inputs"],"baseline API manifest differs")
    api_out=dict(api_in)
    source_modes={}
    journal=stage/"cutover.jsonl"
    def note(s):
        with journal.open("a") as f:
            f.write(json.dumps({"utc":dt.datetime.now(dt.timezone.utc).isoformat(),"step":s})+"\n")
            f.flush()
            os.fsync(f.fileno())
    for n,h in paths.items():
        must(n.startswith(("apps/hub/src/","apps/api/app/")) and (root/n).resolve()==root/n,"unexpected source "+n)
        p=root/n
        backup=stage/"rollback/files"/n
        must(shasum(stage/"payload"/n)==h["after"] and shasum(backup)==h["before"],"bad payload/rollback bytes: "+n)
        must(p.parent.is_dir() and not p.is_dir(),"unexpected deployment target: "+n)
        if n.startswith("apps/api/app/"):
            api_out[n.removeprefix("apps/api/app/")]=h["after"]
        source_modes[n]=stat.S_IMODE(backup.stat().st_mode) if h["before"] else 0o644
    def verify(candidate):
        api_actual=driver["api_inventory"](root/"apps/api/app")
        must(api_actual==(api_out if candidate else api_in),"API source drift")
        must(tree(shared["inventory"](hub))==ready["candidate_hub" if candidate else "baseline_hub"],"Hub input drift")
        for n,h in paths.items():
            must(shasum(root/n)==h["after" if candidate else "before"],"live drift "+n)
        actual=tree(shared["public_output"](hub/".output"))
        must(actual==ready["candidate_output" if candidate else "baseline_output"],"live output drift")
        other=tree(shared["public_output"](new_output))
        must(other==ready["baseline_output" if candidate else "candidate_output"],"staged output drift")
    was_candidate=action=="rollback"
    verify(was_candidate)
    if was_candidate:
        must(saved_marker.is_file() and json.loads(saved_marker.read_bytes())["sha"]==manifest["base"],"prior marker missing")
    else:
        changed=subprocess.check_output(["find","apps","-newer",str(marker),"-type","f"],cwd=root,text=True)
        for n in changed.splitlines():
            # A rolled-back replacement can have a newer mtime, but its source bytes
            # were just verified against the committed, exact preimage above.
            must(n in paths or ("/__pycache__/" in n and n.endswith(".pyc")) or
                 n.startswith(("apps/api/uploads/","apps/api/var/","apps/hub/dist/downloads/")),"new runtime drift: "+n)
    if action=="verify":
        print("Verified staged and live source/output hashes; no activation")
        return
    if not was_candidate and not saved_marker.exists():
        replace(saved_marker,marker.read_bytes(),0o600)
    def service(verb,name):
        subprocess.run(["sudo","-n","/usr/bin/systemctl",verb,"madrasti-"+name+".service"],check=True,timeout=90)
    def setsource(n,candidate):
        h=paths[n]
        if not candidate and h["before"] is None:
            (root/n).unlink()
        else:
            data=(stage/("payload" if candidate else "rollback/files")/n).read_bytes()
            replace(root/n,data,source_modes[n])
    def restart(candidate):
        service("start","api")
        http("http://127.0.0.1:8010/api/v1/health",200,40)
        service("start","hub")
        http("http://127.0.0.1:8012/",200,40)
        http("http://127.0.0.1:8012/study/lesson/1",200)
        http("http://127.0.0.1:8012/study/creation/review",200)
        http("http://127.0.0.1:8010/api/v1/modules/study/studio/nav-counts",401)
        if candidate:
            http("http://127.0.0.1:8010/api/v1/modules/study/lessons/1/review-comments",401)
    done=[]
    exchanged=False
    try:
        note("begin "+action)
        service("stop","hub")
        service("stop","api")
        for n in paths:
            setsource(n,not was_candidate)
            done.append(n)
            note("source "+n)
        driver["exchange"](new_output,hub/".output")
        exchanged=True
        note("exchanged SSR")
        restart(not was_candidate)
        verify(not was_candidate)
        now=dt.datetime.now(dt.timezone.utc).isoformat()
        if was_candidate:
            doc=json.loads(saved_marker.read_bytes())
            doc["restored_utc"]=now
        else:
            doc={"sha":sha,"activated_utc":now,"stage":str(stage),"api_source_tree":tree(api_out),
                 "hub_input_tree":ready["candidate_hub"],"hub_output_tree":ready["candidate_output"],
                 "files":paths,"hub_output_backup":str(new_output),"backup":str(stage/"rollback")}
        note("verified "+action)
        # Last operation after both services and digests pass.
        replace(marker,(json.dumps(doc,indent=2)+"\n").encode(),0o600)
    except BaseException:
        note("failure; restoring pre-operation state")
        service("stop","hub")
        service("stop","api")
        if exchanged:
            driver["exchange"](new_output,hub/".output")
        for n in reversed(done):
            setsource(n,was_candidate)
        restart(was_candidate)
        verify(was_candidate)
        note("restored pre-operation state")
        raise
    print(action+" successful: "+sha)


def local():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sha",required=True)
    p.add_argument("--stage",required=True)
    g=p.add_mutually_exclusive_group()
    g.add_argument("--activate",action="store_true")
    g.add_argument("--rollback",action="store_true")
    a=p.parse_args()
    repo=Path(__file__).resolve().parents[2]
    def git(*args):
        return subprocess.check_output(["git","-C",str(repo),*args])
    must(re.fullmatch(r"[a-f0-9]{40}",a.sha),"full SHA required")
    if not a.rollback:
        refs=git("ls-remote","origin","refs/heads/main","refs/heads/feat/arabic-library-run-01").splitlines()
        must(len(refs)==2 and all(r.split()[0].decode()==a.sha for r in refs),"main and approved branch must be at SHA")
    def read(n):
        return git("show",a.sha+":"+n)
    m=json.loads(read(MANIFEST))
    composed={}
    # Use the same committed composition code as staging; never trust a READY payload hash alone.
    ns={"__name__":"stage"}
    exec(read(STAGER),ns)
    for n,origin in m["source"].items():
        b=ns["compose"](m,n,origin,read,git)[1]
        composed[n]=hashlib.sha256(b).hexdigest()
    script=""
    for alias,path in [("common",COMMON),("driver",STAGER),("ops",SELF)]:
        script+=f"{alias}={{'__name__':'embedded'}}\nexec({read(path).decode()!r},{alias})\n"
    op="rollback" if a.rollback else "activate" if a.activate else "verify"
    script+=f"ops['cutover'](common,driver,{m!r},{a.stage!r},{a.sha!r},{op!r},{composed!r})\n"
    subprocess.run(["ssh","-o","BatchMode=yes","qusay@voxbulk.com","cd /www/madrasti && python3 -"],
                   input=script.encode(),check=True)


if __name__=="__main__":
    local()
