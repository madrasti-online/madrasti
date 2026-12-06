#!/usr/bin/env python3
"""Run all educational content architecture protection regression scripts."""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

SCRIPTS = [
    "test_architecture_protection.py",
    "test_generation_gate_categories.py",
    "test_approvals_publish_gate.py",
    "test_content_quality_regression.py",
    "test_unrelated_heuristic.py",
    "test_integrity_regression.py",
]


def main() -> int:
    here = Path(__file__).resolve().parent
    failed: list[str] = []
    for name in SCRIPTS:
        path = here / name
        print(f"\n=== {name} ===")
        r = subprocess.run([sys.executable, str(path)], cwd=str(here.parent))
        if r.returncode != 0:
            failed.append(name)
    print("\n=== SUMMARY ===")
    if failed:
        print("FAILED:", ", ".join(failed))
        return 1
    print("ALL_PASSED", len(SCRIPTS))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
