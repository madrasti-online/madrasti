"""Linux-only filesystem rehearsal of partial failure, activation, rollback, and reactivation.

Run `python3 -m unittest test_studio_cutover.py` from a copy of scripts/release.
Systemd and HTTP are mocked here; real localhost SSR + old bundles are tested by scoped_studio.
"""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import scoped_hub as common
import scoped_studio as driver
import studio_cutover as ops


@unittest.skipUnless(hasattr(__import__("os"),"fchmod"), "Linux filesystem test")
class CutoverTest(unittest.TestCase):
    def test_partial_failure_then_activate_rollback(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            sha="7"*40
            base="6"*40
            stage=root/("_release_staging/studio-"+sha[:12]+"-test")
            source={"apps/api/app/study.py":"new","apps/hub/src/Studio.tsx":"base"}
            files={};composed={}
            def put(path,data):
                path.parent.mkdir(parents=True,exist_ok=True)
                path.write_bytes(data)
            def put_json(p,obj):
                put(p,json.dumps(obj).encode())
            for n,origin in source.items():
                b=n.encode()
                before=None
                p=root/n
                p.parent.mkdir(parents=True,exist_ok=True)
                if origin=="base":
                    put(p,b"old")
                    put(stage/"rollback/files"/n,b"old")
                    before=ops.shasum(p)
                put(stage/"payload"/n,b)
                composed[n]=hashlib.sha256(b).hexdigest()
                files[n]={"before":before,"after":composed[n]}
            put(root/"apps/hub/.output/server",b"old SSR")
            put(stage/"hub/.output/server",b"new SSR")
            api={}
            put_json(stage/"api-inputs.json",api)
            t=common.tree_digest
            def hub(root_hub):
                return {"src/Studio.tsx":ops.shasum(root_hub/"src/Studio.tsx")}
            m={"source":source,"base":base,"api_inputs":t(api),"hub_inputs":t(hub(root/"apps/hub")),
               "hub_output":t(common.public_output(root/"apps/hub/.output"))}
            ready={"files":files,"release":sha,"baseline_api":m["api_inputs"],"baseline_hub":m["hub_inputs"],
                   "baseline_output":m["hub_output"],"candidate_hub":t({"src/Studio.tsx":composed["apps/hub/src/Studio.tsx"]}),
                   "candidate_output":t(common.public_output(stage/"hub/.output"))}
            put_json(stage/"READY.json",ready)
            marker=root/"_deploy_backups/last-api-hub-deploy.json"
            put_json(marker,{"sha":base})
            def run(action):
                ops.cutover({**vars(common),"inventory":hub},{**vars(driver),"ROOT":root},m,str(stage),sha,action,composed)
            with patch.object(ops.subprocess,"run", wraps=ops.subprocess.run) as proc:
                # Only systemd is stubbed. Real `find`, flock, renameat2, file replacements and hashes.
                real=proc._mock_wraps
                proc.side_effect=lambda argv,*a,**kw: None if argv[:1]==["sudo"] else real(argv,*a,**kw)
                with patch.object(ops,"http",side_effect=[RuntimeError("injected first health failure"),None,None,None,None,None]):
                    with self.assertRaisesRegex(RuntimeError,"injected"):
                        run("activate")
                self.assertEqual(json.loads(marker.read_bytes())["sha"],base)
                self.assertFalse((root/"apps/api/app/study.py").exists())
                self.assertEqual((root/"apps/hub/src/Studio.tsx").read_bytes(),b"old")
                self.assertEqual((root/"apps/hub/.output/server").read_bytes(),b"old SSR")
                # Failure restored source by replacement; clock-based detection must whitelist exact rollback preimages.
                with patch.object(ops,"http"):
                    run("activate")
                    self.assertEqual(json.loads(marker.read_bytes())["sha"],sha)
                    run("rollback")
                    self.assertEqual(json.loads(marker.read_bytes())["sha"],base)
                    self.assertFalse((root/"apps/api/app/study.py").exists())
                    self.assertEqual((root/"apps/hub/.output/server").read_bytes(),b"old SSR")
                    run("activate")
