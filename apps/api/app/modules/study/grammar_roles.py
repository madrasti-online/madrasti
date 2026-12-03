"""Central semantic colour system for Arabic grammar / morphology / teaching labels.

Roles are explicit IDs from structured content — never inferred from surface text.
"""

from __future__ import annotations

from typing import Any

# Grammatical roles (النحو / الإعراب)
GRAMMAR_ROLES: dict[str, dict[str, str]] = {
    "subject": {"label": "المبتدأ", "color": "#1d4ed8", "kind": "grammar"},
    "predicate": {"label": "الخبر", "color": "#15803d", "kind": "grammar"},
    "verb": {"label": "الفعل", "color": "#7e22ce", "kind": "grammar"},
    "agent": {"label": "الفاعل", "color": "#1d4ed8", "kind": "grammar"},
    "object": {"label": "المفعول به", "color": "#b45309", "kind": "grammar"},
}

# Morphology categories (الصرف) — distinct from grammar role IDs
MORPHOLOGY_ROLES: dict[str, dict[str, str]] = {
    "past": {"label": "الماضي", "color": "#7e22ce", "kind": "morphology"},
    "present": {"label": "المضارع", "color": "#0369a1", "kind": "morphology"},
    "imperative": {"label": "الأمر", "color": "#be185d", "kind": "morphology"},
    "root": {"label": "الجذر", "color": "#0f766e", "kind": "morphology"},
    "pattern": {"label": "الوزن", "color": "#a16207", "kind": "morphology"},
    "singular": {"label": "المفرد", "color": "#1d4ed8", "kind": "morphology"},
    "dual": {"label": "المثنى", "color": "#15803d", "kind": "morphology"},
    "plural": {"label": "الجمع", "color": "#b45309", "kind": "morphology"},
}

# Teaching / content labels (not grammatical roles)
TEACHING_ROLES: dict[str, dict[str, str]] = {
    "meaning": {"label": "المعنى", "color": "#1d4ed8", "kind": "teaching"},
    "example": {"label": "مثال", "color": "#15803d", "kind": "teaching"},
    "form": {"label": "الشكل", "color": "#7e22ce", "kind": "teaching"},
    "rule": {"label": "قاعدة", "color": "#b45309", "kind": "teaching"},
    "note": {"label": "ملاحظة", "color": "#0f766e", "kind": "teaching"},
    "comprehension": {"label": "فهم النص", "color": "#1d4ed8", "kind": "teaching"},
    "answer": {"label": "الإجابة", "color": "#15803d", "kind": "teaching"},
    "compare_a": {"label": "مقارنة أ", "color": "#1d4ed8", "kind": "teaching"},
    "compare_b": {"label": "مقارنة ب", "color": "#7e22ce", "kind": "teaching"},
    "correct": {"label": "صحيح", "color": "#15803d", "kind": "teaching"},
    "incorrect": {"label": "خطأ شائع", "color": "#b91c1c", "kind": "teaching"},
}

ALL_ROLES: dict[str, dict[str, str]] = {
    **GRAMMAR_ROLES,
    **MORPHOLOGY_ROLES,
    **TEACHING_ROLES,
}

# Seed pack sometimes reused grammar role keys for non-grammar labels.
# Map demo misuse → proper teaching/morphology IDs when converting.
SEED_ROLE_REMAP: dict[str, dict[str, str]] = {
    "morphology": {"verb": "past", "subject": "present", "predicate": "imperative"},
    "vocabulary": {"subject": "meaning", "predicate": "example"},
    "letter": {"subject": "form", "predicate": "example"},
    "reading": {"subject": "comprehension", "predicate": "answer"},
    "spelling": {"subject": "rule", "predicate": "rule"},
    "comparison": {"subject": "compare_a", "verb": "compare_b", "predicate": "compare_b"},
}


def role_meta(role_id: str | None) -> dict[str, str]:
    rid = str(role_id or "").strip()
    if rid in ALL_ROLES:
        return {"id": rid, **ALL_ROLES[rid]}
    return {"id": rid or "unknown", "label": rid or "—", "color": "#475569", "kind": "unknown"}


def roles_catalog() -> dict[str, Any]:
    return {
        "grammar": GRAMMAR_ROLES,
        "morphology": MORPHOLOGY_ROLES,
        "teaching": TEACHING_ROLES,
        "all": ALL_ROLES,
    }


def remap_seed_role(template_id: str, role: str | None) -> str:
    tid = str(template_id or "")
    rid = str(role or "").strip()
    table = SEED_ROLE_REMAP.get(tid) or {}
    return table.get(rid, rid)
