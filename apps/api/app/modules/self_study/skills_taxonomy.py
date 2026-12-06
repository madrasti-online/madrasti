"""Self Study educational skill taxonomy, category bridges, and prerequisite graph.

Placement skill ids and Study category_ids are different namespaces; this module bridges them.
"""

from __future__ import annotations

from typing import Any

# Canonical Self Study skill ids used in Skills Map + curriculum.
SKILLS: dict[str, dict[str, str]] = {
    "letters": {"en": "Letter recognition", "ar": "تمييز الحروف"},
    "letter_sounds": {"en": "Letters and sounds", "ar": "الحروف والأصوات"},
    "vowels": {"en": "Vowel marks (tashkeel)", "ar": "الحركات والتشكيل"},
    "word_decoding": {"en": "Word formation / decoding", "ar": "تكوين وقراءة الكلمات"},
    "vocabulary": {"en": "Vocabulary", "ar": "المفردات"},
    "reading": {"en": "Reading", "ar": "القراءة"},
    "reading_comprehension": {"en": "Reading comprehension", "ar": "فهم المقروء"},
    "spelling": {"en": "Spelling", "ar": "الإملاء"},
    "writing": {"en": "Writing", "ar": "الكتابة"},
    "listening": {"en": "Listening", "ar": "الاستماع"},
    "grammar": {"en": "Grammar", "ar": "النحو"},
    "morphology": {"en": "Morphology", "ar": "الصرف"},
    "syntax": {"en": "Sentence construction", "ar": "بناء الجمل"},
    "rhetoric": {"en": "Rhetoric", "ar": "البلاغة"},
    "literature": {"en": "Literature", "ar": "الأدب"},
    "assessment": {"en": "Review & assessment", "ar": "المراجعة والتقييم"},
}

# Educational prerequisites: skill -> must-have prior skills (direct edges).
PREREQUISITES: dict[str, list[str]] = {
    "letter_sounds": ["letters"],
    "vowels": ["letters"],
    "word_decoding": ["letters", "vowels"],
    "vocabulary": ["word_decoding"],
    "reading": ["word_decoding", "vocabulary"],
    "reading_comprehension": ["reading"],
    "spelling": ["letters", "vowels", "word_decoding"],
    "writing": ["spelling", "vocabulary"],
    "listening": ["vowels"],
    "grammar": ["reading", "vocabulary"],
    "morphology": ["vocabulary", "word_decoding"],
    "syntax": ["grammar", "reading"],
    "rhetoric": ["syntax", "reading_comprehension"],
    "literature": ["reading_comprehension"],
    "assessment": [],
}

# Study category_id -> placement/curriculum skill ids (primary first).
CATEGORY_TO_SKILLS: dict[str, list[str]] = {
    "letters": ["letters", "letter_sounds"],
    "grammar": ["grammar"],
    "morphology": ["morphology"],
    "spelling": ["spelling", "writing"],
    "reading": ["reading", "reading_comprehension"],
    "stories": ["reading_comprehension", "reading"],
    "vocabulary": ["vocabulary"],
    "syntax": ["syntax"],
    "writing": ["writing", "spelling"],
    "rhetoric": ["rhetoric"],
    "literature": ["literature", "reading_comprehension"],
    "listening": ["listening"],
    "assessment": ["assessment"],
}

# Age-appropriate comprehensive skill ladders (ordered).
AGE_CURRICULUM_SKILLS: dict[str, list[str]] = {
    "4-6": [
        "letters",
        "letter_sounds",
        "vowels",
        "word_decoding",
        "vocabulary",
        "reading",
        "spelling",
        "listening",
        "writing",
    ],
    "7-9": [
        "letters",
        "vowels",
        "word_decoding",
        "vocabulary",
        "reading",
        "reading_comprehension",
        "spelling",
        "writing",
        "grammar",
        "listening",
        "morphology",
    ],
    "10-12": [
        "vocabulary",
        "reading",
        "reading_comprehension",
        "spelling",
        "writing",
        "grammar",
        "morphology",
        "syntax",
        "listening",
        "assessment",
    ],
    "13-16": [
        "vocabulary",
        "reading_comprehension",
        "writing",
        "grammar",
        "morphology",
        "syntax",
        "rhetoric",
        "literature",
        "listening",
        "assessment",
    ],
    "adult": [
        "letters",
        "vowels",
        "word_decoding",
        "vocabulary",
        "reading",
        "reading_comprehension",
        "spelling",
        "writing",
        "grammar",
        "morphology",
        "syntax",
        "listening",
        "assessment",
    ],
}

GOAL_TO_SKILLS: dict[str, list[str]] = {
    "reading": ["reading", "reading_comprehension", "word_decoding"],
    "writing": ["writing", "spelling"],
    "vocabulary": ["vocabulary"],
    "grammar": ["grammar", "morphology", "syntax"],
    "morphology": ["morphology"],
    "comprehension": ["reading_comprehension"],
    "listening": ["listening"],
    "speaking": [],  # unassessable by MCQ — never fabricate speaking lessons as proven need
    "comprehensive": [],
}

DIFFICULTY_TO_INT = {"easy": 1, "medium": 2, "hard": 3}


def skill_label(skill_id: str, lang: str = "en") -> str:
    row = SKILLS.get(skill_id) or {"en": skill_id.replace("_", " "), "ar": skill_id}
    return row["ar"] if lang == "ar" else row["en"]


def validate_prerequisite_graph(graph: dict[str, list[str]] | None = None) -> list[str]:
    """Return list of error strings; empty means valid (no cycles, unknown nodes OK as leaves)."""
    g = graph or PREREQUISITES
    errors: list[str] = []
    visiting: set[str] = set()
    visited: set[str] = set()

    def dfs(node: str, stack: list[str]) -> None:
        if node in visiting:
            cycle = " -> ".join(stack[stack.index(node) :] + [node])
            errors.append(f"circular_dependency:{cycle}")
            return
        if node in visited:
            return
        visiting.add(node)
        for nxt in g.get(node, []):
            dfs(nxt, stack + [nxt])
        visiting.remove(node)
        visited.add(node)

    for skill in list(g.keys()):
        dfs(skill, [skill])
    return sorted(set(errors))


def topological_skills(skill_ids: list[str]) -> list[str]:
    """Order skills so prerequisites appear before dependents when present in the set."""
    wanted = set(skill_ids)
    indeg = {s: 0 for s in wanted}
    edges: dict[str, list[str]] = {s: [] for s in wanted}
    for s in wanted:
        for pre in PREREQUISITES.get(s, []):
            if pre in wanted:
                edges[pre].append(s)
                indeg[s] += 1
    queue = sorted([s for s, d in indeg.items() if d == 0], key=lambda x: skill_ids.index(x) if x in skill_ids else 0)
    out: list[str] = []
    while queue:
        n = queue.pop(0)
        out.append(n)
        for m in edges[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                queue.append(m)
                queue.sort(key=lambda x: skill_ids.index(x) if x in skill_ids else 0)
    # append any leftover (cycle survivors) in original order
    for s in skill_ids:
        if s not in out:
            out.append(s)
    return out


def prerequisites_satisfied(skill_id: str, mastered: set[str]) -> bool:
    return all(p in mastered for p in PREREQUISITES.get(skill_id, []))


def level_to_proficiency(level_id: str | None) -> str:
    mapping = {
        "L1": "foundations",
        "L2": "foundations",
        "L3": "early_reading",
        "L4": "developing",
        "L5": "confident",
        "L6": "confident",
    }
    return mapping.get(level_id or "", "developing")


def map_category_to_skills(category_id: str | None) -> list[str]:
    if not category_id:
        return []
    return list(CATEGORY_TO_SKILLS.get(category_id, []))


def age_band_skills(age_band: str | None) -> list[str]:
    return list(AGE_CURRICULUM_SKILLS.get(age_band or "7-9") or AGE_CURRICULUM_SKILLS["7-9"])


def taxonomy_summary() -> dict[str, Any]:
    return {
        "skills": SKILLS,
        "prerequisites": PREREQUISITES,
        "prerequisite_validation_errors": validate_prerequisite_graph(),
        "category_to_skills": CATEGORY_TO_SKILLS,
        "age_curriculum_skills": AGE_CURRICULUM_SKILLS,
    }
