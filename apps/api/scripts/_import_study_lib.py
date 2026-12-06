"""Import study pure-python modules without loading the full FastAPI app package."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType


def _load(name: str, path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise ImportError(name)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def load_quality_stack(api_root: Path | None = None) -> dict:
    root = api_root or Path(__file__).resolve().parents[1]
    study = root / "app" / "modules" / "study"
    for pkg in ("app", "app.modules", "app.modules.study", "app.core"):
        if pkg not in sys.modules:
            m = ModuleType(pkg)
            m.__path__ = []  # type: ignore[attr-defined]
            sys.modules[pkg] = m

    # Minimal settings stub for lesson_flow.absolute_media_url
    if "app.core.config" not in sys.modules:
        cfg = ModuleType("app.core.config")

        class _S:
            api_public_url = "https://api.madrasti.online"

        cfg.settings = _S()  # type: ignore[attr-defined]
        sys.modules["app.core.config"] = cfg

    arabic_integrity = _load(
        "app.modules.study.arabic_integrity", study / "arabic_integrity.py"
    )
    content_schemas = _load(
        "app.modules.study.content_schemas", study / "content_schemas.py"
    )
    student_text = _load("app.modules.study.student_text", study / "student_text.py")
    content_quality = _load(
        "app.modules.study.content_quality", study / "content_quality.py"
    )
    content_pipeline = _load(
        "app.modules.study.content_pipeline", study / "content_pipeline.py"
    )
    lesson_flow = _load("app.modules.study.lesson_flow", study / "lesson_flow.py")
    content_integrity = _load(
        "app.modules.study.content_integrity", study / "content_integrity.py"
    )
    return {
        "arabic_integrity": arabic_integrity,
        "content_schemas": content_schemas,
        "student_text": student_text,
        "content_quality": content_quality,
        "content_pipeline": content_pipeline,
        "lesson_flow": lesson_flow,
        "content_integrity": content_integrity,
        "validate_referential_integrity": content_integrity.validate_referential_integrity,
        "sync_flow_to_content": content_integrity.sync_flow_to_content,
        "invalidate_stale_audio": content_integrity.invalidate_stale_audio,
        "apply_known_arabic_fixes": content_integrity.apply_known_arabic_fixes,
        "preserve_page_media": content_integrity.preserve_page_media,
        "gate_generated_content": content_pipeline.gate_generated_content,
    }
