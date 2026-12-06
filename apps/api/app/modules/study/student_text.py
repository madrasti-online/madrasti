"""Student-facing teaching text: clear reading path (instruction → hero → parts).

Images are left alone. This module only shapes text / definitions / text_display.

=============================================================================
STUDENT TEXT RULES (keep in sync with qa + content_quality)
=============================================================================
1) Reading path: التعليمات (start) → hero text → شرح الأجزاء (optional).
2) هدف stays behind (i) only — never a big on-page card dump.
3) NEVER put quiz answers as the hero (except إثبات/نفي contrast samples).
4) Authored explanation_ar / passage_ar is CANONICAL. Do not rewrite meaning.
5) NEVER split educational sentences on Arabic commas (،) or colons.
   - Parallel definition cards may use ؛ or ، و ONLY when safe.
   - NEVER split inside parentheses (protects الفاصلة (،)).
   - NEVER invent a period before «مثل:».
6) STORY / READING passages:
   - Keep Arabic commas (،) inside sentences.
   - Split on sentence stops (. ؟ !) only.
   - Sentence end = standard full stop (.) — NEVER Urdu (۔).
   - 2+ sentences → one sentence per line (text_display=step_lines).
7) Strip studio title suffixes from student title.
8) No image briefs / teacher-meta / النص duplicate cards on the student page.
9) Template adapts to category; content is never truncated to fit a template.
=============================================================================
"""

from __future__ import annotations

import re
from typing import Any

IMPERATIVE_START = re.compile(
    r"^(اقرأ|اِقْرَأ|استمع|اسْتَمِع|اختر|اِخْتَر|أجب|أَجِب|اكتب|ابحث|انتبه|رتّب|رتب|"
    r"انظر|جرّب|حوّل|أكمل|ميّز|ميز|راجع|تابع|لاحظ|لَاحِظ)",
    re.UNICODE,
)
TEACHER_DROP = re.compile(
    r"(مسؤولية المراجع|ليست اختبار تحديد مستوى|بعد اعتماد التسجيل|تقييم النطق)",
    re.UNICODE,
)
MITHL_RE = re.compile(r"^(?P<rule>.+?)\s+مثل\s*[:：]\s*(?P<ex>.+)$", re.UNICODE)
ARROW_RE = re.compile(r"^(?P<a>.+?)\s*←\s*(?P<b>.+)$", re.UNICODE)
PARTICLE_LINE_RE = re.compile(
    r"^(?P<label>الواو|الفاء|ثم|ثُمَّ|ثُمّ|واو|فاء)"
    r"(?:\s+(?:حرف)?\s*)?(?P<body>تجمع|تدل|تفيد|تعني|تربط|.+)$",
    re.UNICODE,
)
# Commas that are educational symbols or mid-list letter inventories
PROTECT_COMMA_CONTEXT = re.compile(
    r"(الفاصلة|النقطة|الفاصلة المنقوطة|علامة|حرف|الحروف).{0,12}[،,]|"
    r"[،,].{0,8}(الفاصلة|النقطة)|"
    r"\([^)]*[،,][^)]*\)|"
    r"(?:^|[\s:])[اأإآبدذرزووةىيئء]+(?:\s*[،,]\s*[اأإآبدذرزووةىيئء]+){2,}",
    re.UNICODE,
)


def student_facing_title(title: str) -> str:
    """Drop studio activity suffix like '— اختيار التركيب' from the student title."""
    t = (title or "").strip()
    for sep in (" — ", " – ", " - "):
        if sep in t:
            head, tail = t.split(sep, 1)
            if any(
                x in tail
                for x in (
                    "اختيار",
                    "تمييز",
                    "ترتيب",
                    "مطابقة",
                    "إكمال",
                    "تخطيط",
                    "استماع",
                    "قراءة",
                )
            ):
                return head.strip()
    return t


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip()


def split_sentences(text: str) -> list[str]:
    """Split on sentence-ending punctuation only — never on ، or :."""
    parts = re.split(r"(?<=[\.\!\؟\?])\s+", (text or "").strip())
    return [p.strip() for p in parts if p and p.strip()]


def _short_label(rule: str) -> str:
    rule = re.sub(r"^و\s*", "", (rule or "").strip())
    words = rule.split()
    if len(words) <= 3:
        return rule[:40]
    stop = {
        "هي",
        "هو",
        "هيَ",
        "هوَ",
        "يعني",
        "يدل",
        "تكون",
        "يكون",
        "يثبت",
        "تنفيه",
        "تتبع",
        "نزن",
        "نمد",
        "نسأل",
        "نشير",
        "تتكون",
        "تثبت",
        "تنفي",
    }
    for i, w in enumerate(words):
        if w in stop and i > 0:
            return " ".join(words[:i])[:40]
    return " ".join(words[:3])[:40]


def _is_imperative(s: str) -> bool:
    return bool(IMPERATIVE_START.search((s or "").strip()))


def _is_teacher_meta(s: str) -> bool:
    return bool(TEACHER_DROP.search(s or ""))


def _protect_parentheses(text: str) -> tuple[str, dict[str, str]]:
    """Replace parenthetical spans with placeholders so commas inside stay intact."""
    mapping: dict[str, str] = {}

    def repl(m: re.Match[str]) -> str:
        key = f"⟦P{len(mapping)}⟧"
        mapping[key] = m.group(0)
        return key

    return re.sub(r"\([^)]*\)", repl, text or ""), mapping


def _restore_placeholders(text: str, mapping: dict[str, str]) -> str:
    out = text or ""
    for k, v in mapping.items():
        out = out.replace(k, v)
    return out


def _should_avoid_comma_split(text: str) -> bool:
    t = text or ""
    if PROTECT_COMMA_CONTEXT.search(t):
        return True
    if "(،)" in t or "(,)" in t or "الفاصلة" in t or "النقطة" in t:
        return True
    # letter inventory: ا، د، ذ، ر
    if re.search(r"(الحروف|حروف).{0,20}[اأإآبدذرزو].{0,3}[،,]", t):
        return True
    return False


def _split_parallel_defs(s: str) -> list[str]:
    """Split one dense sentence into parallel definitions — never destroy punctuation."""
    s = (s or "").strip().rstrip(".!?؟").strip()
    if not s:
        return []
    if _should_avoid_comma_split(s):
        return [s]

    protected, mapping = _protect_parentheses(s)
    parts = [p.strip() for p in re.split(r"\s*؛\s*", protected) if p and p.strip()]
    out: list[str] = []
    for part in parts:
        if "،" in part and re.search(r"،\s*و", part) and not _should_avoid_comma_split(part):
            bits = [b.strip() for b in re.split(r"\s*،\s*", part) if b and b.strip()]
            if len(bits) >= 2:
                for b in bits:
                    cleaned = re.sub(r"^و\s*", "", b).strip(" .")
                    cleaned = _restore_placeholders(cleaned, mapping)
                    if len(cleaned) >= 6:
                        out.append(cleaned)
                continue
        cleaned = re.sub(r"^و\s*", "", part).strip(" .")
        cleaned = _restore_placeholders(cleaned, mapping)
        if cleaned:
            out.append(cleaned)
    return out if len(out) >= 2 else ([_restore_placeholders(s, mapping)] if s else [])


def _split_trait_clauses(text: str) -> list[str]:
    """Split dense trait lists into lines — refuses unsafe comma splits."""
    text = (text or "").strip()
    if not text:
        return []
    if _should_avoid_comma_split(text):
        return [text.rstrip(".")]
    sents = split_sentences(text)
    out: list[str] = []
    for sent in sents:
        s = sent.strip().rstrip(".").strip()
        if not s:
            continue
        if "؛" in s or re.search(r"،\s*و", s):
            bits = _split_parallel_defs(s)
            if len(bits) >= 2:
                out.extend(bits)
                continue
        # Only split long ، lists when each chunk is a full clause (3+ words)
        if len(s) > 90 and s.count("،") >= 2 and not _should_avoid_comma_split(s):
            protected, mapping = _protect_parentheses(s)
            parts = re.split(r"\s*،\s*", protected)
            chunks = []
            for p in parts:
                c = re.sub(r"^و\s*", "", p).strip(" .")
                c = _restore_placeholders(c, mapping)
                if len(c.split()) >= 3 and len(c) >= 12:
                    chunks.append(c)
            if len(chunks) >= 2 and len(chunks) == len(parts):
                out.extend(chunks)
                continue
        out.append(s)
    return out


def extract_optional_cards(explanation: str, *, instruction: str = "") -> list[dict[str, str]]:
    """Extract optional teaching cards WITHOUT mutating the canonical explanation."""
    expl = (explanation or "").strip()
    instr = norm(instruction)
    if not expl or (instr and norm(expl) == instr):
        return []
    cards: list[dict[str, str]] = []
    for sent in split_sentences(expl):
        raw = sent.strip()
        if not raw or (instr and norm(raw) == instr) or _is_teacher_meta(raw) or _is_imperative(raw):
            continue
        m2 = ARROW_RE.match(raw)
        if m2:
            left = norm(m2.group("a"))
            right = norm(m2.group("b"))
            # Only treat as form card when both sides are short forms (not a full rule sentence)
            if len(left.split()) <= 3 and len(right.split()) <= 4 and "←" in raw:
                cards.append(
                    {
                        "label": left[:40] or "شكل",
                        "text": right,
                        "role": "form",
                    }
                )
                continue
            # Otherwise keep full sentence in hero only — do not emit fragment cards
            continue
        # Particle lines only when the whole sentence is a particle definition
        pm = PARTICLE_LINE_RE.match(raw.rstrip(".!?؟"))
        if pm and len(raw) < 120:
            lab = pm.group("label").strip()
            if lab in ("واو",):
                lab = "الواو"
            if lab in ("فاء",):
                lab = "الفاء"
            if lab in ("ثم", "ثُمّ"):
                lab = "ثُمَّ"
            body = re.sub(r"^(الواو|الفاء|ثُمَّ|ثم|واو|فاء)\s*", "", raw.strip()).strip()
            cards.append({"label": lab, "text": body or raw, "role": "rule"})
    return cards[:6]


def split_explanation(
    explanation: str,
    *,
    instruction: str = "",
) -> tuple[str, list[dict[str, str]], str]:
    """Return (hero_text, teaching_defs, text_display).

    Hero prefers the authored explanation with safe sentence line-breaks.
    Destructive comma rewriting is no longer used for the hero body.
    """
    expl = (explanation or "").strip().replace("۔", ".")
    instr = norm(instruction)
    if not expl:
        return "", [], "paragraph"
    if instr and norm(expl) == instr:
        return "", [], "paragraph"
    if _is_imperative(expl) and len(split_sentences(expl)) <= 2:
        return "", [], "paragraph"

    cards = extract_optional_cards(expl, instruction=instruction)

    # Particle-only lessons: labeled lines are helpful
    particle_cards = [c for c in cards if c.get("label") in ("الواو", "الفاء", "ثُمَّ", "ثم")]
    if len(particle_cards) >= 2 and len(norm(expl)) < 220:
        hero_lines = [f"{c['label']}: {c['text']}" for c in particle_cards]
        other = [c for c in cards if c not in particle_cards]
        return "\n".join(hero_lines), other, "fact_lines"

    # Canonical hero = authored sentences (preserve commas / مثل: / parentheses)
    sents = split_sentences(expl)
    if len(sents) >= 2:
        cleaned = []
        for s in sents:
            s = re.sub(r"\s+", " ", s.strip())
            if not s:
                continue
            if s[-1] not in ".!?؟":
                s = s + "."
            cleaned.append(s)
        return "\n".join(cleaned), cards, "step_lines"

    if sents:
        s = re.sub(r"\s+", " ", sents[0].strip())
        if s and s[-1] not in ".!?؟":
            s = s + "."
        return s, cards, "paragraph"

    return expl, cards, "paragraph"


def format_story_passage(
    passage: str,
    *,
    authored_display: str | None = None,
) -> tuple[str, str]:
    """Format story/reading passage for students (Arabic, not Urdu)."""
    raw = (passage or "").strip()
    display = (authored_display or "").strip() or "paragraph"
    if not raw:
        return "", display

    if display in ("fact_lines", "step_lines") and "\n" in raw:
        return raw.replace("۔", "."), display

    cleaned = raw.replace("\r\n", "\n").replace("\r", "\n").replace("۔", ".")
    parts = re.split(r"(?<=[\.!\؟\?])\s+", cleaned.replace("\n", " "))
    sentences: list[str] = []
    for p in parts:
        p = re.sub(r"\s+", " ", (p or "").strip())
        if not p:
            continue
        if p[-1] == ".":
            p = p[:-1].rstrip() + "."
        elif p[-1] not in "!؟?":
            p = p + "."
        sentences.append(p)

    if len(sentences) >= 2:
        return "\n".join(sentences), "step_lines"
    if sentences:
        return sentences[0], display if display != "step_lines" else "paragraph"
    return raw.replace("۔", "."), display


def _examples_from_questions(act: dict[str, Any], *, limit: int = 4) -> list[str]:
    out: list[str] = []
    for q in act.get("questions") or []:
        if not isinstance(q, dict):
            continue
        if str(q.get("kind") or "") not in ("multiple_choice", "mcq", ""):
            continue
        correct = set(str(x) for x in (q.get("correct_option_ids") or []))
        for opt in q.get("options") or []:
            if not isinstance(opt, dict):
                continue
            if correct and str(opt.get("id")) not in correct:
                continue
            t = norm(str(opt.get("text") or ""))
            if t and t not in out and len(t) <= 80:
                out.append(t)
            if len(out) >= limit:
                return out
    return out


def _template_for_act(act: dict[str, Any], *, has_passage: bool) -> str:
    if has_passage:
        return "reading"
    cid = str(act.get("category_id") or "").strip()
    try:
        from app.modules.study.content_schemas import preferred_template, resolve_category_id

        resolved = resolve_category_id(cid or act.get("category"))
        if resolved:
            return preferred_template(resolved)
    except Exception:
        pass
    mapping = {
        "letters": "letter",
        "grammar": "nominal",
        "morphology": "morphology",
        "spelling": "spelling",
        "vocabulary": "vocabulary",
        "rhetoric": "comparison",
        "syntax": "nominal",
        "writing": "vocabulary",
        "listening": "reading",
        "assessment": "vocabulary",
        "literature": "reading",
        "reading": "reading",
        "stories": "reading",
    }
    return mapping.get(cid, "vocabulary")


def source_body_preserved(source: str, rendered: str) -> bool:
    """True when rendered body still contains essential source punctuation/words."""
    from app.modules.study.arabic_integrity import canonical_arabic

    src = canonical_arabic(source).replace("\n", " ")
    ren = canonical_arabic(rendered).replace("\n", " ")
    if not src:
        return True
    # Must not destroy Arabic comma count by more than half when source has them
    if src.count("،") >= 1 and ren.count("،") < max(1, src.count("،") // 2):
        # Allow if commas were only list separators turned into newlines BUT paren comma must remain
        if "(،)" in src and "(،)" not in ren and "الفاصلة" in src:
            return False
        if "الفاصلة" in src and "،" in src and "،" not in ren:
            return False
    # Must not invent '. مثل:' breakage
    if "مثل:" in src and ". مثل:" in ren and ". مثل:" not in src:
        return False
    # Core content: first 40 letters of Arabic should appear
    letters = re.findall(r"[\u0600-\u06FF]+", src)
    if letters:
        head = "".join(letters[:8])
        ren_letters = "".join(re.findall(r"[\u0600-\u06FF]+", ren))
        if head and head not in ren_letters and letters[0] not in ren_letters:
            return False
    return True


def build_student_page_fields(act: dict[str, Any]) -> dict[str, Any]:
    """Build clear teaching fields from a curriculum activity dict.

    Authored explanation/passage is canonical — formatting may add line breaks /
    terminal stops, but must not fragment meaning or destroy punctuation.
    """
    from app.modules.study.arabic_integrity import canonical_arabic

    instruction = canonical_arabic(str(act.get("instruction_ar") or ""))
    explanation = canonical_arabic(str(act.get("explanation_ar") or ""))
    passage = canonical_arabic(str(act.get("passage_ar") or ""))
    objectives = [canonical_arabic(str(o)) for o in (act.get("objectives_ar") or []) if str(o).strip()][:3]
    authored_display = str(act.get("text_display") or "").strip()
    title_raw = str(act.get("title_ar") or "").strip()
    title = student_facing_title(title_raw)

    if "اختيار التركيب" in title_raw or "تمييز السمات" in title_raw:
        if instruction.startswith("اِقْرَأِ") or instruction.startswith("اقرأ"):
            instruction = f"اقرأ الشرح أولاً، ثم اختر الإجابة الصحيحة عن «{title}»."

    definitions: list[dict[str, str]] = []
    if instruction:
        definitions.append({"label": "التعليمات", "text": instruction, "role": "note"})
    for o in objectives:
        definitions.append({"label": "هدف", "text": o, "role": "comprehension"})

    category_id = str(act.get("category_id") or "").strip()
    # Literature often stores body in explanation_ar (no separate passage)
    use_as_passage = passage or (
        explanation if category_id == "literature" and explanation and not _is_imperative(explanation) else ""
    )

    if use_as_passage and (passage or category_id == "literature"):
        hero, display = format_story_passage(use_as_passage, authored_display=authored_display or None)
        tip_src = explanation if passage and explanation and explanation != use_as_passage else ""
        tip_cards = extract_optional_cards(tip_src, instruction=instruction)
        for c in tip_cards[:4]:
            definitions.append(c)
        template = _template_for_act(act, has_passage=True)
    else:
        hero, tip_cards, display = split_explanation(explanation, instruction=instruction)
        # Safety: if splitter corrupted source, fall back to canonical explanation
        if explanation and hero and not source_body_preserved(explanation, hero):
            hero = explanation if explanation[-1] in ".!?؟" else explanation + "."
            display = "step_lines" if len(split_sentences(explanation)) >= 2 else "paragraph"
            tip_cards = []
        for c in tip_cards[:6]:
            definitions.append(c)
        if "إثبات" in title and "نفي" in title:
            q_examples = _examples_from_questions(act, limit=3)
            if len(q_examples) >= 2:
                # Keep full explanation as first teaching body; examples as fact lines after
                expl_hero, _, expl_display = split_explanation(explanation, instruction=instruction)
                if expl_hero and source_body_preserved(explanation, expl_hero):
                    hero = expl_hero
                    display = expl_display
                    definitions.append(
                        {
                            "label": "أمثلة",
                            "text": "\n".join(
                                e if e[-1] in ".!?؟" else e + "." for e in q_examples[:3]
                            ),
                            "role": "example",
                        }
                    )
                else:
                    hero = "\n".join(e if e[-1] in ".!?؟" else e + "." for e in q_examples[:3])
                    display = "fact_lines"
        elif not hero and explanation and not _is_imperative(explanation):
            hero = explanation if explanation[-1] in ".!?؟" else explanation + "."
            display = "paragraph"
        if authored_display in ("fact_lines", "step_lines") and "\n" in (hero or ""):
            display = authored_display
        template = _template_for_act(act, has_passage=False)

    sentence = (hero.split("\n", 1)[0] if hero else "")
    return {
        "kind": "visual_teaching",
        "template_id": template,
        "title": title or None,
        "text": hero,
        "sentence": sentence[:500],
        "text_display": display or "paragraph",
        "definitions": definitions,
        "note": "",
        "tokens": [],
        "canonical_explanation_ar": explanation or None,
        "canonical_passage_ar": passage or None,
        "recording_script_ar": canonical_arabic((hero or "").replace("\n", " ")),
    }


def clear_redundant_alt(page: dict[str, Any], lesson_title: str = "") -> None:
    alt = norm(str(page.get("image_alt") or ""))
    title = norm(str(page.get("title") or lesson_title or ""))
    body = norm(str(page.get("text") or ""))
    if alt and (alt == title or alt == body):
        page["image_alt"] = ""


def reconstruct_story_from_fragments(page: dict[str, Any], trailing_pages: list[dict[str, Any]] | None = None) -> str:
    """Rebuild a coherent story when older imports stuffed scenes into def labels."""
    parts: list[str] = []
    body = str(page.get("text") or "").strip()
    if body:
        parts.append(body.rstrip("."))
    for d in page.get("definitions") or []:
        if not isinstance(d, dict):
            continue
        lab = norm(str(d.get("label") or ""))
        t = str(d.get("text") or "").strip()
        if not t:
            continue
        if lab in ("التعليمات", "تعليمات") or lab.startswith("هدف"):
            continue
        # Fragmented story piece: label looks like start of Arabic sentence
        if re.match(r"^[\u0600-\u06FF]", lab) and lab not in ("قاعدة", "ملاحظة", "مثال", "تعريف"):
            # Prefer full text field; if text starts with label, use text only
            if t.startswith(lab[: min(8, len(lab))]):
                parts.append(t.rstrip("."))
            else:
                parts.append(t.rstrip("."))
        elif lab in ("قاعدة", "ملاحظة", "مثال") and len(t) > 20:
            parts.append(t.rstrip("."))
    for p in trailing_pages or []:
        t = str(p.get("text") or "").strip()
        if t:
            parts.append(t.rstrip("."))
        for d in p.get("definitions") or []:
            if not isinstance(d, dict):
                continue
            lab = norm(str(d.get("label") or ""))
            dt = str(d.get("text") or "").strip()
            if dt and lab not in ("التعليمات", "تعليمات") and not lab.startswith("هدف"):
                if re.match(r"^[\u0600-\u06FF]", lab):
                    parts.append(dt.rstrip("."))
    # Deduplicate while preserving order
    seen: set[str] = set()
    uniq: list[str] = []
    for p in parts:
        k = norm(p)
        if not k or k in seen:
            continue
        seen.add(k)
        uniq.append(p)
    if not uniq:
        return body
    return ". ".join(uniq) + "."


def repair_existing_page(page: dict[str, Any], *, lesson_title: str = "", trailing_pages: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Best-effort clarity fix when no curriculum act is available."""
    from app.modules.study.arabic_integrity import canonical_arabic, scrub_internal_meta

    p = dict(page)
    text = scrub_internal_meta(canonical_arabic(str(p.get("text") or "")))
    sentence = str(p.get("sentence") or "").strip()
    defs_in = [d for d in (p.get("definitions") or []) if isinstance(d, dict)]
    instruction = ""
    objectives: list[str] = []
    other: list[dict[str, str]] = []
    storyish_defs = 0
    for d in defs_in:
        lab = norm(str(d.get("label") or ""))
        t = scrub_internal_meta(str(d.get("text") or "").strip())
        if not t:
            continue
        if lab in ("التعليمات", "تعليمات"):
            instruction = t
        elif lab == "هدف" or lab.startswith("هدف"):
            objectives.append(t)
        elif lab in ("النص", "نص", "الجملة"):
            continue
        else:
            if re.match(r"^[\u0600-\u06FF]", lab) and lab not in ("قاعدة", "ملاحظة", "مثال", "تعريف", "سمة"):
                storyish_defs += 1
            other.append({"label": lab or "ملاحظة", "text": t, "role": str(d.get("role") or "note")})

    display = str(p.get("text_display") or "paragraph")
    template = str(p.get("template_id") or "")

    # Reconstruct smashed stories (lesson 1 pattern)
    if template == "reading" and (storyish_defs >= 1 or trailing_pages):
        rebuilt = reconstruct_story_from_fragments(p, trailing_pages)
        body, display = format_story_passage(rebuilt, authored_display="step_lines")
        p["text"] = body
        p["sentence"] = (body.split("\n", 1)[0] if body else sentence)[:500]
        p["text_display"] = display
        p["definitions"] = (
            ([{"label": "التعليمات", "text": instruction, "role": "note"}] if instruction else [])
            + [{"label": "هدف", "text": o, "role": "comprehension"} for o in objectives[:3]]
        )
        p["note"] = ""
        p["recording_script_ar"] = canonical_arabic(body.replace("\n", " "))
        if not p.get("title"):
            p["title"] = lesson_title
        clear_redundant_alt(p, lesson_title)
        return p

    if template == "reading" or (display == "paragraph" and text.count(".") + text.count("۔") >= 2):
        body, display = format_story_passage(text, authored_display=display)
        p["text"] = body
        p["sentence"] = (body.split("\n", 1)[0] if body else sentence)[:500]
        p["text_display"] = display
        p["definitions"] = (
            ([{"label": "التعليمات", "text": instruction, "role": "note"}] if instruction else [])
            + [{"label": "هدف", "text": o, "role": "comprehension"} for o in objectives[:3]]
            + other
        )
        p["note"] = ""
        if not p.get("title"):
            p["title"] = lesson_title
        clear_redundant_alt(p, lesson_title)
        return p

    # Non-story: prefer keeping text if it already looks complete; only format sentences
    body = text
    if body and ". مثل:" in body and "مثل:" in body:
        # undo false period before مثل
        body = body.replace(". مثل:", " مثل:")
    if body and "الفاصلة (" in body and "،" not in body.split("الفاصلة", 1)[-1][:8]:
        # common corruption الفاصلة (\n) → restore if note/other has it
        body = re.sub(r"الفاصلة\s*\(\s*\)", "الفاصلة (،)", body)
        body = body.replace("الفاصلة (\n)", "الفاصلة (،)")

    sents = split_sentences(body)
    if len(sents) >= 2:
        body = "\n".join(s if s[-1] in ".!?؟" else s + "." for s in sents)
        display = "step_lines"
    elif body and body[-1] not in ".!?؟":
        body = body + "."

    definitions: list[dict[str, str]] = []
    if instruction:
        definitions.append({"label": "التعليمات", "text": instruction, "role": "note"})
    for o in objectives[:3]:
        definitions.append({"label": "هدف", "text": o, "role": "comprehension"})
    seen = {norm(body)}
    for c in other:
        t = norm(c.get("text") or "")
        if not t or t in seen:
            continue
        # Drop truncated labels that are story/rule fragments mistaken as labels
        lab = str(c.get("label") or "")
        if lab and len(lab.split()) >= 3 and not lab.endswith((":", "؟")):
            # keep as plain note with full text only
            definitions.append({"label": "ملاحظة", "text": c["text"], "role": "note"})
        else:
            definitions.append(c)
        seen.add(t)

    p["kind"] = "visual_teaching"
    p["text"] = body
    p["sentence"] = (body.split("\n", 1)[0] if body else sentence)[:500]
    p["text_display"] = display or "paragraph"
    p["definitions"] = definitions
    p["note"] = ""
    p["recording_script_ar"] = canonical_arabic(body.replace("\n", " "))
    if not p.get("title"):
        p["title"] = lesson_title
    clear_redundant_alt(p, lesson_title)
    return p
