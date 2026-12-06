"""Versioned Arabic Self Study objective graph (Owner decision D2).

Each objective: stable ID, skill, band, prerequisites, evidence types, mastery criteria.
Hard prerequisite enforcement is applied by curriculum_engine (D3).
Educational thresholds remain provisional until educator approval.
"""

from __future__ import annotations

from typing import Any

from app.modules.self_study import proficiency_mapping as pmap

GRAPH_VERSION = "madrasti-arabic-objectives-v1-provisional"

# evidence_types: mcq | activity_score | oral_supported | parent_report | diagnostic
# mastery: provisional policy — enough independent evidence occasions (educator must approve cutoffs)

def _obj(
    oid: str,
    *,
    skill: str,
    band: str,
    title_en: str,
    title_ar: str,
    prereqs: list[str] | None = None,
    evidence_types: list[str] | None = None,
    mastery_min_correct: int = 3,
    mastery_min_attempts: int = 4,
    mastery_min_accuracy: float = 0.75,
    category_ids: list[str] | None = None,
    requires_adult: bool = False,
    requires_audio: bool = False,
) -> dict[str, Any]:
    return {
        "id": oid,
        "skill": skill,
        "band": band,
        "title_en": title_en,
        "title_ar": title_ar,
        "prerequisite_ids": prereqs or [],
        "evidence_types": evidence_types or ["mcq", "activity_score"],
        "mastery_criteria": {
            "provisional": True,
            "min_correct": mastery_min_correct,
            "min_attempts": mastery_min_attempts,
            "min_accuracy": mastery_min_accuracy,
            "independent_occasions": 2,
        },
        "category_ids": category_ids or [],
        "requires_adult_assistance": requires_adult,
        "requires_audio": requires_audio,
        "graph_version": GRAPH_VERSION,
    }


# Full objective catalogue — literacy chain + oral/vocab branches + grammar branch
OBJECTIVES: dict[str, dict[str, Any]] = {
    "OBJ-LET-RECOG-F1": _obj(
        "OBJ-LET-RECOG-F1",
        skill="letters",
        band="foundation_1",
        title_en="Recognise isolated Arabic letters",
        title_ar="تمييز الحروف العربية منفردة",
        category_ids=["letters"],
    ),
    "OBJ-LET-POS-F1": _obj(
        "OBJ-LET-POS-F1",
        skill="letters",
        band="foundation_1",
        title_en="Recognise letter positional forms",
        title_ar="تمييز أشكال الحرف بحسب موقعه",
        prereqs=["OBJ-LET-RECOG-F1"],
        category_ids=["letters"],
    ),
    "OBJ-LET-SOUND-F1": _obj(
        "OBJ-LET-SOUND-F1",
        skill="letter_sounds",
        band="foundation_1",
        title_en="Match letters to basic sounds",
        title_ar="ربط الحرف بصوته الأساسي",
        prereqs=["OBJ-LET-RECOG-F1"],
        category_ids=["letters"],
        evidence_types=["mcq", "activity_score", "oral_supported"],
    ),
    "OBJ-VOW-SHORT-F1": _obj(
        "OBJ-VOW-SHORT-F1",
        skill="vowels",
        band="foundation_1",
        title_en="Identify short vowel marks (fatha, kasra, damma)",
        title_ar="تمييز الحركات القصيرة",
        prereqs=["OBJ-LET-RECOG-F1"],
        category_ids=["letters"],
    ),
    "OBJ-VOW-BLEND-F2": _obj(
        "OBJ-VOW-BLEND-F2",
        skill="vowels",
        band="foundation_2",
        title_en="Blend letter + short vowel into syllables",
        title_ar="دمج الحرف والحركة في مقاطع",
        prereqs=["OBJ-LET-SOUND-F1", "OBJ-VOW-SHORT-F1"],
        category_ids=["letters"],
    ),
    "OBJ-DEC-WORD-F2": _obj(
        "OBJ-DEC-WORD-F2",
        skill="word_decoding",
        band="foundation_2",
        title_en="Decode familiar vowelled words",
        title_ar="قراءة كلمات مشكولة مألوفة",
        prereqs=["OBJ-VOW-BLEND-F2", "OBJ-LET-POS-F1"],
        category_ids=["letters", "reading"],
    ),
    "OBJ-VOC-BASIC-F2": _obj(
        "OBJ-VOC-BASIC-F2",
        skill="vocabulary",
        band="foundation_2",
        title_en="Match basic vocabulary to meaning",
        title_ar="ربط المفردات الأساسية بمعانيها",
        prereqs=["OBJ-DEC-WORD-F2"],
        category_ids=["vocabulary"],
    ),
    "OBJ-VOC-CONTEXT-B1": _obj(
        "OBJ-VOC-CONTEXT-B1",
        skill="vocabulary",
        band="beginner_1",
        title_en="Use vocabulary in short sentence contexts",
        title_ar="استخدام المفردات في سياقات جمل قصيرة",
        prereqs=["OBJ-VOC-BASIC-F2"],
        category_ids=["vocabulary"],
    ),
    "OBJ-READ-SENT-B1": _obj(
        "OBJ-READ-SENT-B1",
        skill="reading",
        band="beginner_1",
        title_en="Read short sentences with support",
        title_ar="قراءة جمل قصيرة بدعم",
        prereqs=["OBJ-DEC-WORD-F2", "OBJ-VOC-BASIC-F2"],
        category_ids=["reading"],
    ),
    "OBJ-READ-FLUENCY-B1": _obj(
        "OBJ-READ-FLUENCY-B1",
        skill="reading",
        band="beginner_1",
        title_en="Improve decoding fluency on short texts",
        title_ar="تحسين طلاقة فك الترميز في نصوص قصيرة",
        prereqs=["OBJ-READ-SENT-B1"],
        category_ids=["reading"],
    ),
    "OBJ-READ-LIT-B1": _obj(
        "OBJ-READ-LIT-B1",
        skill="reading_comprehension",
        band="beginner_1",
        title_en="Literal comprehension of short sentences",
        title_ar="الفهم الحرفي لجمل قصيرة",
        prereqs=["OBJ-READ-SENT-B1", "OBJ-VOC-BASIC-F2"],
        category_ids=["reading", "stories"],
    ),
    "OBJ-READ-CONN-B2": _obj(
        "OBJ-READ-CONN-B2",
        skill="reading_comprehension",
        band="beginner_2",
        title_en="Understand short connected texts",
        title_ar="فهم نصوص قصيرة مترابطة",
        prereqs=["OBJ-READ-LIT-B1", "OBJ-VOC-CONTEXT-B1"],
        category_ids=["reading", "stories"],
    ),
    "OBJ-SPELL-BASIC-B1": _obj(
        "OBJ-SPELL-BASIC-B1",
        skill="spelling",
        band="beginner_1",
        title_en="Spell familiar short words with taught patterns",
        title_ar="كتابة كلمات قصيرة مألوفة وفق الأنماط المدروسة",
        prereqs=["OBJ-DEC-WORD-F2", "OBJ-VOW-SHORT-F1"],
        category_ids=["spelling"],
    ),
    "OBJ-WRITE-SENT-B2": _obj(
        "OBJ-WRITE-SENT-B2",
        skill="writing",
        band="beginner_2",
        title_en="Produce simple written statements",
        title_ar="إنتاج عبارات كتابية بسيطة",
        prereqs=["OBJ-SPELL-BASIC-B1", "OBJ-VOC-CONTEXT-B1"],
        category_ids=["writing", "spelling"],
        evidence_types=["activity_score", "mcq"],
    ),
    "OBJ-LISTEN-FAM-F2": _obj(
        "OBJ-LISTEN-FAM-F2",
        skill="listening",
        band="foundation_2",
        title_en="Understand familiar spoken words with approved audio",
        title_ar="فهم كلمات مسموعة مألوفة بصوت معتمد",
        prereqs=["OBJ-VOW-SHORT-F1"],
        category_ids=["listening"],
        requires_audio=True,
        evidence_types=["mcq", "activity_score"],
    ),
    "OBJ-GRAM-WORDCLASS-B1": _obj(
        "OBJ-GRAM-WORDCLASS-B1",
        skill="grammar",
        band="beginner_1",
        title_en="Distinguish noun, verb, and particle in context",
        title_ar="تمييز الاسم والفعل والحرف في السياق",
        prereqs=["OBJ-READ-SENT-B1", "OBJ-VOC-BASIC-F2"],
        category_ids=["grammar"],
    ),
    "OBJ-GRAM-NUMBER-B2": _obj(
        "OBJ-GRAM-NUMBER-B2",
        skill="grammar",
        band="beginner_2",
        title_en="Recognise singular, dual, and plural forms",
        title_ar="تمييز المفرد والمثنى والجمع",
        prereqs=["OBJ-GRAM-WORDCLASS-B1"],
        category_ids=["grammar"],
    ),
    "OBJ-MORPH-ROOT-B2": _obj(
        "OBJ-MORPH-ROOT-B2",
        skill="morphology",
        band="beginner_2",
        title_en="Notice common word patterns from taught roots",
        title_ar="ملاحظة أنماط صرفية شائعة من جذور مدروسة",
        prereqs=["OBJ-VOC-CONTEXT-B1", "OBJ-DEC-WORD-F2"],
        category_ids=["morphology"],
    ),
    "OBJ-SYN-SIMPLE-I1": _obj(
        "OBJ-SYN-SIMPLE-I1",
        skill="syntax",
        band="intermediate_1",
        title_en="Build simple well-formed sentences",
        title_ar="بناء جمل بسيطة سليمة التركيب",
        prereqs=["OBJ-GRAM-WORDCLASS-B1", "OBJ-READ-CONN-B2"],
        category_ids=["syntax"],
    ),
    "OBJ-ASSESS-CUM-B1": _obj(
        "OBJ-ASSESS-CUM-B1",
        skill="assessment",
        band="beginner_1",
        title_en="Cumulative review of recently taught objectives",
        title_ar="مراجعة تراكمية للأهداف المدروسة حديثاً",
        prereqs=[],
        category_ids=["assessment", "reading", "vocabulary", "letters"],
    ),
}


def all_objectives() -> list[dict[str, Any]]:
    return list(OBJECTIVES.values())


def get_objective(oid: str) -> dict[str, Any] | None:
    return OBJECTIVES.get(oid)


def validate_objective_graph(graph: dict[str, dict[str, Any]] | None = None) -> list[str]:
    g = graph or OBJECTIVES
    errors: list[str] = []
    visiting: set[str] = set()
    visited: set[str] = set()

    def dfs(node: str, stack: list[str]) -> None:
        if node in visiting:
            errors.append("circular:" + "->".join(stack[stack.index(node) :] + [node]))
            return
        if node in visited:
            return
        visiting.add(node)
        obj = g.get(node)
        if obj is None:
            errors.append(f"missing_node:{node}")
            visiting.remove(node)
            return
        for pre in obj.get("prerequisite_ids") or []:
            if pre not in g:
                errors.append(f"missing_prereq:{node}->{pre}")
            else:
                dfs(pre, stack + [pre])
        visiting.remove(node)
        visited.add(node)

    for oid in g:
        dfs(oid, [oid])
    return sorted(set(errors))


def objectives_for_skills(skills: list[str], *, bands: list[str] | None = None) -> list[dict[str, Any]]:
    band_set = set(bands) if bands else None
    out = []
    for o in OBJECTIVES.values():
        if o["skill"] not in skills:
            continue
        if band_set is not None and o["band"] not in band_set:
            continue
        out.append(o)
    # topological by prereqs within set
    ids = {o["id"] for o in out}
    indeg = {o["id"]: 0 for o in out}
    edges: dict[str, list[str]] = {o["id"]: [] for o in out}
    for o in out:
        for p in o["prerequisite_ids"]:
            if p in ids:
                edges[p].append(o["id"])
                indeg[o["id"]] += 1
    queue = [i for i, d in indeg.items() if d == 0]
    ordered_ids: list[str] = []
    while queue:
        n = queue.pop(0)
        ordered_ids.append(n)
        for m in edges[n]:
            indeg[m] -= 1
            if indeg[m] == 0:
                queue.append(m)
    by_id = {o["id"]: o for o in out}
    return [by_id[i] for i in ordered_ids if i in by_id] + [o for o in out if o["id"] not in ordered_ids]


def prerequisites_met(objective_id: str, mastered: set[str]) -> bool:
    obj = OBJECTIVES.get(objective_id)
    if obj is None:
        return False
    return all(p in mastered for p in obj.get("prerequisite_ids") or [])


def locked_reason(objective_id: str, mastered: set[str]) -> list[str]:
    obj = OBJECTIVES.get(objective_id)
    if obj is None:
        return ["unknown_objective"]
    return [p for p in (obj.get("prerequisite_ids") or []) if p not in mastered]


def map_lesson_categories_to_objectives(category_id: str | None, band: str | None = None) -> list[str]:
    if not category_id:
        return []
    bands = pmap.bands_suitable_for_learner(band or "foundation_1") if band else None
    ids = []
    for o in OBJECTIVES.values():
        if category_id in (o.get("category_ids") or []):
            if bands is None or o["band"] in bands:
                ids.append(o["id"])
    return ids


def graph_document() -> dict[str, Any]:
    return {
        "version": GRAPH_VERSION,
        "status": "provisional_pending_educator_approval",
        "objective_count": len(OBJECTIVES),
        "validation_errors": validate_objective_graph(),
        "objectives": all_objectives(),
        "proficiency_mapping_version": pmap.MAPPING_VERSION,
    }
