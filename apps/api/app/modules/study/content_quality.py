"""Central Content Quality Checker for study lessons.

Combines deterministic validation with optional advisory AI review.
AI findings are never claimed as guaranteed linguistic accuracy.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from app.modules.study.arabic_integrity import (
    URDU_FULL_STOP,
    canonical_arabic,
    duplicate_field_pairs,
    has_urdu_full_stop,
    is_metadata_leak,
    looks_incomplete_sentence,
    looks_like_paradigm_or_forms,
    script_sha256,
    sentence_fragments,
    strip_diacritics,
)
from app.modules.study.content_schemas import (
    CATEGORY_TEMPLATES,
    preferred_template,
    resolve_category_id,
    validate_activity_against_category,
)
from app.modules.study.student_text import _is_imperative, _is_teacher_meta, norm

BRIEF_MARKERS = ("رسم كرتوني", "بلا أي نص أو حروف", "خلفية بسيطة، بلا أي نص")
SEVERITIES = ("critical", "high", "medium", "low", "info")


def _issue(
    *,
    code: str,
    severity: str,
    message: str,
    lesson_id: int | None = None,
    external_id: str | None = None,
    page_ref: str | None = None,
    field: str | None = None,
    original: str | None = None,
    suggested: str | None = None,
    advisory: bool = False,
) -> dict[str, Any]:
    return {
        "code": code,
        "severity": severity if severity in SEVERITIES else "medium",
        "message": message,
        "lesson_id": lesson_id,
        "external_id": external_id,
        "page_ref": page_ref,
        "field": field,
        "original": original,
        "suggested": suggested,
        "advisory": advisory,
        "ai_guaranteed": False,
    }


def _page0(content: dict) -> tuple[dict, str]:
    pages = content.get("pages") or []
    if pages and isinstance(pages[0], dict):
        return pages[0], "pages[0]"
    return {}, "pages[0]"


def _is_hidden_listening_page(
    page: dict[str, Any],
    *,
    source_act: dict[str, Any] | None = None,
    category_id: str | None = None,
) -> bool:
    """Listening lessons intentionally show instruction as page.text while the
    recorded passage stays in recording_script_ar / audio_script and is hidden
    until after submission (audio_only_before_answer).
    """
    cat = str(
        category_id
        or (source_act or {}).get("category_id")
        or (source_act or {}).get("content_type")
        or page.get("_category_id")
        or ""
    ).lower()
    vis = str(page.get("student_transcript_visibility") or "").lower()
    if vis in ("after_submission_only", "hidden_until_submit", "audio_only_before_answer"):
        return True
    if cat in ("listening", "استماع", "الاستماع والمحادثة"):
        script = str(page.get("recording_script_ar") or page.get("audio_script") or "").strip()
        body = str(page.get("text") or "").strip()
        if script and body and canonical_arabic(script) != canonical_arabic(body):
            return True
    # Job-shaped markers sometimes mirrored onto the page
    if str(page.get("target_ref") or "") == "hidden_listening_passage":
        return True
    if str(page.get("visibility") or "") == "audio_only_before_answer":
        return True
    return False


def check_page(
    page: dict[str, Any],
    *,
    lesson_id: int | None = None,
    external_id: str | None = None,
    page_ref: str = "pages[0]",
    source_act: dict[str, Any] | None = None,
    answer_texts: set[str] | None = None,
    category_id: str | None = None,
) -> list[dict[str, Any]]:
    """Deterministic page-level quality checks."""
    issues: list[dict[str, Any]] = []
    text = str(page.get("text") or "")
    note = str(page.get("note") or "")
    instruction = ""
    objectives: list[str] = []
    for d in page.get("definitions") or []:
        if not isinstance(d, dict):
            continue
        lab = norm(str(d.get("label") or ""))
        t = str(d.get("text") or "")
        if lab in ("التعليمات", "تعليمات"):
            instruction = t
        elif lab.startswith("هدف"):
            objectives.append(t)

    if has_urdu_full_stop(text) or has_urdu_full_stop(note) or has_urdu_full_stop(instruction):
        issues.append(
            _issue(
                code="urdu_full_stop",
                severity="high",
                message="استخدام نقطة أردية (۔) بدل النقطة العربية (.)",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="text",
                original=text[:200],
                suggested=text.replace(URDU_FULL_STOP, "."),
            )
        )

    if is_metadata_leak(text) or is_metadata_leak(note):
        issues.append(
            _issue(
                code="metadata_visible",
                severity="critical",
                message="بيانات داخلية / أوامر توليد ظاهرة للطالب",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="text",
                original=(text or note)[:240],
            )
        )

    for marker in BRIEF_MARKERS:
        if marker in text or marker in note:
            issues.append(
                _issue(
                    code="image_brief_visible",
                    severity="critical",
                    message="موجز صورة توليد ظاهر للطالب",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    field="note" if marker in note else "text",
                    original=marker,
                )
            )

    if _is_teacher_meta(text) or _is_teacher_meta(note):
        issues.append(
            _issue(
                code="teacher_meta_visible",
                severity="high",
                message="ملاحظات المراجع ظاهرة للطالب",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
            )
        )

    # Instruction / objectives are required on the primary teaching page only
    require_teaching_chrome = page_ref == "pages[0]" or str(page_ref).endswith("[0]")
    if require_teaching_chrome and not instruction and source_act and source_act.get("instruction_ar"):
        issues.append(
            _issue(
                code="missing_instruction",
                severity="high",
                message="التعليمات مفقودة في صفحة الطالب رغم وجودها في المصدر",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="definitions.التعليمات",
                suggested=str(source_act.get("instruction_ar")),
            )
        )

    if require_teaching_chrome and not objectives and source_act and source_act.get("objectives_ar"):
        issues.append(
            _issue(
                code="missing_objectives",
                severity="high",
                message="الأهداف التعليمية مفقودة في العرض",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="definitions.هدف",
            )
        )

    template = str(page.get("template_id") or "")
    display = str(page.get("text_display") or "paragraph")
    category_hint = str(
        category_id
        or (source_act or {}).get("category_id")
        or page.get("_category_id")
        or ""
    )
    is_story = template == "reading" or bool(source_act and source_act.get("passage_ar"))
    # Literature / rhetoric explanatory prose uses reading template but is not a story scene
    story_category = category_hint in ("", "stories", "reading", "listening")

    if is_story and text and story_category:
        frags = sentence_fragments(text)
        if len(frags) >= 2 and "\n" not in text and display == "paragraph":
            issues.append(
                _issue(
                    code="story_mashed_paragraph",
                    severity="high",
                    message="قصة متعددة الجمل معروضة كفقرة واحدة دون فواصل أسطر",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    field="text",
                    original=text[:280],
                    suggested="\n".join(frags),
                )
            )
        # Story body must not equal a vocabulary definition mash
        # Require definition-like "X: Y" chunks separated by ؛ — bare mid-sentence ؛ is valid MSA
        if "؛" in text and "مثل" not in text[:40] and len(frags) <= 1:
            clauses = [c.strip() for c in text.split("؛") if c.strip()]
            def_like = sum(1 for c in clauses if ":" in c or " هو " in c or c.startswith(("ال", "أن")))
            if def_like >= 2 or (len(clauses) >= 3 and all(len(c.split()) <= 8 for c in clauses)):
                issues.append(
                    _issue(
                        code="story_looks_like_definitions",
                        severity="medium",
                        message="نص قصة يبدو كتعريفات مفصولة بفاصلة منقوطة",
                        lesson_id=lesson_id,
                        external_id=external_id,
                        page_ref=page_ref,
                        field="text",
                    )
                )

    last_line = text.split("\n")[-1] if text else ""
    if (
        last_line
        and looks_incomplete_sentence(last_line)
        and not is_story
        and not looks_like_paradigm_or_forms(last_line)
        and template not in ("morphology", "letter", "comparison", "spelling")
    ):
        issues.append(
            _issue(
                code="incomplete_sentence",
                severity="medium",
                message="جملة تبدو ناقصة أو بلا علامة ترقيم ختامية",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="text",
                original=last_line[:160],
            )
        )

    for a, b in duplicate_field_pairs(page):
        issues.append(
            _issue(
                code="duplicate_fields",
                severity="medium",
                message=f"تكرار محتوى بين الحقول: {a} / {b}",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field=a,
            )
        )

    # Quiz spoiler: hero equals a correct answer
    answers = answer_texts or set()
    body_n = norm(text)
    if body_n and answers and body_n in answers:
        title = str(page.get("title") or "")
        if not ("إثبات" in title and "نفي" in title):
            issues.append(
                _issue(
                    code="hero_spoils_answers",
                    severity="critical",
                    message="نص البطل يعرض إجابة السؤال الصحيح",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    field="text",
                    original=text[:120],
                )
            )

    hidden_listening = _is_hidden_listening_page(
        page, source_act=source_act, category_id=category_id
    )
    # Also treat meta.instruction match as listening-OK when category is listening
    if not instruction and source_act:
        instruction = str(source_act.get("instruction_ar") or "")

    if instruction and body_n and body_n == norm(instruction):
        if hidden_listening:
            issues.append(
                _issue(
                    code="body_equals_instruction_listening_ok",
                    severity="info",
                    message="استماع: متن الصفحة = التعليمات عمداً؛ النص المسموع مخفي حتى بعد الإجابة",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    advisory=True,
                )
            )
        else:
            issues.append(
                _issue(
                    code="body_equals_instruction",
                    severity="high",
                    message="متن الدرس مطابق للتعليمات فقط",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                )
            )

    if text and _is_imperative(text) and len(sentence_fragments(text)) <= 2 and not is_story:
        if (
            not hidden_listening
            and source_act
            and source_act.get("explanation_ar")
            and not _is_imperative(str(source_act["explanation_ar"]))
        ):
            issues.append(
                _issue(
                    code="body_is_only_imperative",
                    severity="high",
                    message="متن الدرس أمر واجب فقط رغم وجود شرح في المصدر",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    suggested=str(source_act.get("explanation_ar"))[:300],
                )
            )

    # Audio / script mismatch
    audio_script = str(page.get("audio_script") or page.get("recording_script_ar") or "")
    if audio_script and text:
        if script_sha256(audio_script) != script_sha256(text.replace("\n", " ")):
            # Allow script == passage with different line breaks
            if canonical_arabic(audio_script).replace("\n", " ") != canonical_arabic(text).replace("\n", " "):
                if hidden_listening:
                    # Expected: page shows instruction; audio carries the hidden passage.
                    issues.append(
                        _issue(
                            code="audio_text_mismatch_listening_ok",
                            severity="info",
                            message="استماع: نص التسجيل (المقطع المخفي) يختلف عن تعليمات الصفحة — هذا صحيح",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=page_ref,
                            field="audio_script",
                            advisory=True,
                        )
                    )
                else:
                    issues.append(
                        _issue(
                            code="audio_text_mismatch",
                            severity="high",
                            message="نص التسجيل لا يطابق النص المعتمد في الصفحة",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=page_ref,
                            field="audio_script",
                        )
                    )

    align = str(page.get("alignment_status") or "")
    playback_gated = page.get("audio_playback_allowed") is False or page.get("timing_review_required") is True
    if page.get("audio") or page.get("audio_url"):
        if align in ("failed", "none", "", "pending"):
            if playback_gated:
                # Outdated clip retained for history but must not play — product-resolved
                issues.append(
                    _issue(
                        code="audio_awaiting_rerecord",
                        severity="info",
                        message="الصوت موجود لكن التشغيل معطّل بانتظار تسجيل بشري مطابق للنص المعتمد",
                        lesson_id=lesson_id,
                        external_id=external_id,
                        page_ref=page_ref,
                        field="alignment_status",
                        original=align or "none",
                        advisory=True,
                    )
                )
            else:
                issues.append(
                    _issue(
                        code="audio_alignment_incomplete",
                        severity="medium",
                        message="مزامنة الكلمات غير مكتملة أو غير معتمدة — يجب إخفاء التمييز",
                        lesson_id=lesson_id,
                        external_id=external_id,
                        page_ref=page_ref,
                        field="alignment_status",
                        original=align or "none",
                    )
                )

    # Destroyed punctuation / false period before مثل
    if "الفاصلة" in text and "(،)" not in text and "،" not in text:
        issues.append(
            _issue(
                code="destroyed_arabic_comma",
                severity="critical",
                message="رمز الفاصلة العربية (،) مفقود أو مكسور في النص المعروض",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="text",
                original=text[:200],
                suggested="الفاصلة (،)",
            )
        )
    if ". مثل:" in text and source_act and "مثل:" in str(source_act.get("explanation_ar") or "") and ". مثل:" not in str(
        source_act.get("explanation_ar") or ""
    ):
        issues.append(
            _issue(
                code="false_period_before_mathal",
                severity="critical",
                message="نقطة دخيلة قبل «مثل:» تُفسّد الجملة",
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=page_ref,
                field="text",
                original=text[:200],
                suggested=str(source_act.get("explanation_ar") or "")[:300],
            )
        )

    # Truncated / fragmented hero lines
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        if len(line.split()) <= 2 and len(line) <= 12 and re.search(r"[\u0600-\u06FF]", line):
            if source_act and source_act.get("explanation_ar") and line in str(source_act.get("explanation_ar")):
                # single letter/token may be intentional — only flag if source is much longer
                if len(str(source_act.get("explanation_ar"))) > 40:
                    issues.append(
                        _issue(
                            code="fragmented_explanation_line",
                            severity="critical",
                            message="سطر شرح مُقطَّع (كلمة أو كلمتان) رغم وجود شرح كامل في المصدر",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=page_ref,
                            field="text",
                            original=line,
                            suggested=str(source_act.get("explanation_ar") or "")[:300],
                        )
                    )
                    break

    # Source mismatch: rendered body lost essential source content
    title = str(page.get("title") or "")
    ithbat_exception = "إثبات" in title and "نفي" in title
    if source_act and require_teaching_chrome and not ithbat_exception and not hidden_listening:
        src_body = str(source_act.get("passage_ar") or source_act.get("explanation_ar") or "").strip()
        if src_body and text:
            try:
                from app.modules.study.student_text import source_body_preserved

                if not source_body_preserved(src_body, text):
                    issues.append(
                        _issue(
                            code="source_body_corrupted",
                            severity="critical",
                            message="النص المعروض لا يحافظ على نص المصدر المعتمد (ترقيم/معنى)",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=page_ref,
                            field="text",
                            original=text[:240],
                            suggested=src_body[:300],
                        )
                    )
            except Exception:
                pass
    elif hidden_listening and source_act and require_teaching_chrome:
        # For listening, the "source body" is the hidden recording passage, not page.text.
        src_pass = str(
            page.get("recording_script_ar")
            or page.get("audio_script")
            or source_act.get("passage_ar")
            or ""
        ).strip()
        if not src_pass:
            issues.append(
                _issue(
                    code="listening_passage_missing",
                    severity="high",
                    message="درس استماع بلا مقطع مسموع مخفي (recording_script)",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    field="recording_script_ar",
                )
            )

    # Fragmented definition labels (story pieces used as labels)
    for d in page.get("definitions") or []:
        if not isinstance(d, dict):
            continue
        lab = str(d.get("label") or "").strip()
        if lab in ("التعليمات", "هدف", "قاعدة", "ملاحظة", "مثال", "تعريف", "شكل"):
            continue
        if lab.startswith("هدف"):
            continue
        if len(lab.split()) >= 4 and not lab.endswith(":"):
            issues.append(
                _issue(
                    code="fragment_label_as_definition",
                    severity="high",
                    message="تسمية جزء تعليمي مقطوعة تبدو كبداية جملة لا كعنوان",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=page_ref,
                    field=f"definitions.{lab[:40]}",
                    original=lab,
                )
            )

    return issues


_PEDAGOGICAL_LEXICON = {
    "grammar": {
        "مبتدأ",
        "المبتدأ",
        "خبر",
        "الخبر",
        "جملة",
        "اسمية",
        "فعلية",
        "فاعل",
        "مفعول",
        "إعراب",
        "مرفوع",
        "منصوب",
        "مجرور",
        "ضمة",
        "فتحة",
        "كسرة",
        "علامة",
        "رفع",
    },
    "letters": {"حرف", "الحرف", "نقطة", "شكل", "صوت", "كلمة", "وسط", "أول", "آخر", "باء", "تاء", "ثاء"},
    "morphology": {"فعل", "ماض", "مضارع", "أمر", "صيغة", "تصريف", "وزن"},
    "spelling": {"فاصلة", "نقطة", "همزة", "تاء", "رسم", "إملاء", "كتابة"},
    "vocabulary": {"معنى", "ضد", "مرادف", "كلمة", "تعريف"},
    "rhetoric": {"تشبيه", "استعارة", "سجع", "بلاغة", "أسلوب"},
    "literature": {"سرد", "وصف", "حوار", "شعر", "نثر", "أدب"},
    "stories": {"قصة", "حدث", "شخصية", "مشكلة", "حل"},
    "reading": {"نص", "فهم", "فقرة", "سؤال"},
    "syntax": {"ترتيب", "جملة", "تركيب"},
    "writing": {"كتابة", "وصف", "خطة", "فقرة"},
    "listening": {"استمع", "نطق", "تسجيل", "صوت"},
    "assessment": {"اختبار", "مراجعة", "تقييم"},
}


_AR_STOPWORDS = {
    "في",
    "من",
    "على",
    "إلى",
    "الى",
    "عن",
    "مع",
    "هذا",
    "هذه",
    "ذلك",
    "تلك",
    "التي",
    "الذي",
    "ما",
    "هل",
    "أو",
    "او",
    "ثم",
    "قد",
    "كان",
    "كانت",
    "يكون",
    "بين",
    "بعد",
    "قبل",
    "كل",
    "بعض",
    "أي",
    "اى",
    "هنا",
    "هناك",
    "ليس",
    "لا",
    "نعم",
    "إذا",
    "اذا",
    "أن",
    "ان",
    "إن",
}


def _arabic_content_words(*texts: str) -> set[str]:
    words: set[str] = set()
    for t in texts:
        if not t:
            continue
        cleaned = strip_diacritics(t)
        cleaned = re.sub(r"[^\u0600-\u06FFa-zA-Z0-9\s]", " ", cleaned)
        for w in re.findall(r"[\u0600-\u06FF]{3,}", cleaned):
            if w in _AR_STOPWORDS:
                continue
            words.add(w)
            if w.startswith("ال") and len(w) > 4:
                bare = w[2:]
                if bare not in _AR_STOPWORDS:
                    words.add(bare)
    return words


def _question_has_correct_answer(q: dict[str, Any]) -> bool:
    if q.get("correct_option_ids"):
        return True
    if q.get("correct") not in (None, "", []):
        return True
    if q.get("answer") not in (None, ""):
        return True
    if isinstance(q.get("answer_index"), int):
        return True
    opts = q.get("options") or []
    if opts and any(isinstance(o, dict) and o.get("correct") is True for o in opts):
        return True
    return False


def check_activities(
    activities: list[dict[str, Any]],
    *,
    lesson_id: int | None = None,
    external_id: str | None = None,
    page_text: str = "",
    lesson_title: str = "",
    objectives: str = "",
    category_id: str | None = None,
    page_extra_text: str = "",
) -> list[dict[str, Any]]:
    issues: list[dict[str, Any]] = []
    body_words = _arabic_content_words(page_text, page_extra_text, lesson_title, objectives)
    body_words |= set(_PEDAGOGICAL_LEXICON.get(category_id or "", set()))
    for act in activities:
        payload = act.get("payload") if isinstance(act.get("payload"), dict) else {}
        if not payload and isinstance(act.get("payload_json"), str):
            try:
                payload = json.loads(act["payload_json"] or "{}")
            except json.JSONDecodeError:
                payload = {}
        questions = payload.get("questions") or []
        atype = str(act.get("activity_type") or "")
        # These engines carry items/pairs/forms outside a questions[] array
        structured_non_question = {
            "conjugation",
            "letter_order",
            "sentence_order",
            "story_sequence",
            "story_order",
            "matching",
            "memory",
            "flashcard",
            "classify",
            "parsing",
            "dictation",
            "tracing",
            "read_record",
            "hotspot",
            "image_match",
            "drag_text",
        }
        has_structured = any(
            payload.get(k)
            for k in (
                "items",
                "pairs",
                "forms",
                "cards",
                "groups",
                "words",
                "blanks",
                "text_vocalised",
                "target_word",
                "sentence",
                "letters",
                "scrambled",
                "order",
                "sequence",
                "prompt",
                "stem",
                "verb",
                "conjugations",
                "table",
                "rows",
                "options",
                "audio_url",
                "reference_audio_url",
            )
        ) or (len(payload.keys()) >= 2 and "questions" not in payload)
        if (
            not questions
            and atype in ("multiple_choice", "true_false", "fill_blanks", "fill_blank", "assessment")
            and not has_structured
            and atype not in structured_non_question
        ):
            issues.append(
                _issue(
                    code="activity_missing_questions",
                    severity="high",
                    message=f"نشاط بلا أسئلة: {act.get('title') or act.get('id')}",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=f"activity:{act.get('id')}",
                )
            )
        if atype in structured_non_question and not questions and not has_structured:
            issues.append(
                _issue(
                    code="activity_missing_payload",
                    severity="high",
                    message=f"نشاط بنيوي بلا محتوى: {act.get('title') or act.get('id')}",
                    lesson_id=lesson_id,
                    external_id=external_id,
                    page_ref=f"activity:{act.get('id')}",
                )
            )
        for q in questions:
            if not isinstance(q, dict):
                continue
            prompt = str(q.get("prompt") or q.get("question") or "")
            if not prompt.strip():
                issues.append(
                    _issue(
                        code="empty_question_prompt",
                        severity="high",
                        message="سؤال بلا نص",
                        lesson_id=lesson_id,
                        external_id=external_id,
                        page_ref=f"activity:{act.get('id')}",
                    )
                )
            # Unrelated heuristic: prompt tokens vs lesson corpus (not activity title alone)
            act_title = str(act.get("title") or "")
            prompt_words = _arabic_content_words(prompt)
            corpus = body_words | _arabic_content_words(act_title)
            if corpus and prompt_words and not (corpus & prompt_words):
                # only flag if lesson has substantial body corpus
                if len(corpus) >= 6:
                    issues.append(
                        _issue(
                            code="question_possibly_unrelated",
                            severity="low",
                            message="السؤال قد لا يرتبط بنص الدرس (فحص آلي تقريبي)",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=f"activity:{act.get('id')}.q:{q.get('id')}",
                            original=prompt[:160],
                            advisory=True,
                        )
                    )
            kind = str(q.get("kind") or act.get("activity_type") or "")
            if kind in ("multiple_choice", "mcq", "true_false", "assessment", "fill_blanks", "fill_blank"):
                opts = q.get("options") or []
                if opts and not _question_has_correct_answer(q):
                    issues.append(
                        _issue(
                            code="missing_correct_answer",
                            severity="critical",
                            message="سؤال اختيار من متعدد بلا إجابة صحيحة",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=f"activity:{act.get('id')}.q:{q.get('id')}",
                        )
                    )
            # Stale reference audio on read_record when script changed
            if atype == "read_record":
                if payload.get("reference_audio_url") and payload.get("reference_audio_playback_allowed") is False:
                    issues.append(
                        _issue(
                            code="read_record_audio_gated",
                            severity="info",
                            message="الصوت المرجعي لنشاط اقرأ وسجّل معطّل بانتظار تسجيل مطابق",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=f"activity:{act.get('id')}",
                            advisory=True,
                        )
                    )
                elif payload.get("reference_audio_url") and payload.get("timing_review_required") is True:
                    issues.append(
                        _issue(
                            code="read_record_audio_gated",
                            severity="info",
                            message="الصوت المرجعي لنشاط اقرأ وسجّل يحتاج مراجعة",
                            lesson_id=lesson_id,
                            external_id=external_id,
                            page_ref=f"activity:{act.get('id')}",
                            advisory=True,
                        )
                    )
    return issues


def check_lesson(
    lesson: dict[str, Any],
    *,
    source_act: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Full lesson quality report."""
    lesson_id = lesson.get("id")
    external_id = lesson.get("external_id")
    content = lesson.get("content") if isinstance(lesson.get("content"), dict) else {}
    if not content and isinstance(lesson.get("pages"), list):
        content = {"pages": lesson["pages"], "flow": lesson.get("flow")}
    meta = lesson.get("library_meta") if isinstance(lesson.get("library_meta"), dict) else {}
    if not meta and isinstance(content.get("library_meta"), dict):
        meta = content["library_meta"]

    category_id = resolve_category_id(lesson.get("category"), library_meta=meta)
    issues: list[dict[str, Any]] = []

    if not (lesson.get("title") or "").strip():
        issues.append(
            _issue(
                code="missing_title",
                severity="critical",
                message="عنوان الدرس مفقود",
                lesson_id=lesson_id,
                external_id=external_id,
            )
        )

    objectives = lesson.get("objectives") or ""
    if not str(objectives).strip() and not (source_act or {}).get("objectives_ar"):
        issues.append(
            _issue(
                code="missing_lesson_objectives",
                severity="high",
                message="أهداف الدرس مفقودة",
                lesson_id=lesson_id,
                external_id=external_id,
                field="objectives",
            )
        )

    if category_id:
        preferred = preferred_template(category_id)
        page, pref = _page0(content)
        authored = str(page.get("template_id") or "")
        if authored and authored != preferred:
            # reading template OK for stories/literature; vocabulary OK as fallback
            ok_alts = {
                "stories": {"reading"},
                "literature": {"reading"},
                "listening": {"reading", "vocabulary"},
                "grammar": {"nominal", "parsing", "vocabulary"},
                "rhetoric": {"comparison", "vocabulary", "reading"},
                "vocabulary": {"vocabulary", "comparison", "reading"},
                "assessment": {"vocabulary", "reading"},
                "syntax": {"nominal", "reading", "vocabulary"},
                "writing": {"vocabulary", "reading"},
            }
            if authored not in ok_alts.get(category_id, {preferred}):
                issues.append(
                    _issue(
                        code="template_mismatch",
                        severity="medium",
                        message=f"القالب {authored} غير متوافق مع الفئة {category_id} (المفضّل {preferred})",
                        lesson_id=lesson_id,
                        external_id=external_id,
                        page_ref=pref,
                        field="template_id",
                        original=authored,
                        suggested=preferred,
                    )
                )
    else:
        issues.append(
            _issue(
                code="unknown_category",
                severity="medium",
                message=f"فئة غير مصنّفة: {lesson.get('category')}",
                lesson_id=lesson_id,
                external_id=external_id,
                field="category",
            )
        )

    if source_act:
        issues.extend(
            [
                {**iss, "lesson_id": lesson_id, "external_id": external_id}
                for iss in validate_activity_against_category(source_act)
            ]
        )

    # Collect answers for spoiler check
    answer_texts: set[str] = set()
    activities = lesson.get("activities") or []
    for act in activities:
        payload = act.get("payload") if isinstance(act.get("payload"), dict) else {}
        for q in payload.get("questions") or []:
            if not isinstance(q, dict):
                continue
            correct = {str(x) for x in (q.get("correct_option_ids") or [])}
            for opt in q.get("options") or []:
                if isinstance(opt, dict) and (not correct or str(opt.get("id")) in correct):
                    t = norm(str(opt.get("text") or ""))
                    if t:
                        answer_texts.add(t)

    pages = content.get("pages") or []
    if not pages:
        issues.append(
            _issue(
                code="missing_pages",
                severity="critical",
                message="لا توجد صفحات في الدرس",
                lesson_id=lesson_id,
                external_id=external_id,
            )
        )
    page_extra_parts: list[str] = []
    for i, page in enumerate(pages):
        if not isinstance(page, dict):
            continue
        for d in page.get("definitions") or []:
            if isinstance(d, dict):
                page_extra_parts.append(str(d.get("text") or ""))
                page_extra_parts.append(str(d.get("label") or ""))
        page_extra_parts.append(str(page.get("sentence") or ""))
        page_extra_parts.append(str(page.get("note") or ""))
        if i > 0:
            page_extra_parts.append(str(page.get("text") or ""))
        issues.extend(
            check_page(
                page,
                lesson_id=lesson_id,
                external_id=external_id,
                page_ref=f"pages[{i}]",
                source_act=source_act,
                answer_texts=answer_texts,
                category_id=category_id,
            )
        )

    page0, _ = _page0(content)
    issues.extend(
        check_activities(
            activities if isinstance(activities, list) else [],
            lesson_id=lesson_id,
            external_id=external_id,
            page_text=str(page0.get("text") or ""),
            lesson_title=str(lesson.get("title") or ""),
            objectives=str(objectives or ""),
            category_id=category_id,
            page_extra_text="\n".join(page_extra_parts),
        )
    )

    # Publication gates (informational)
    if lesson.get("status") == "published":
        if not lesson.get("linguistic_approved"):
            issues.append(
                _issue(
                    code="published_without_linguistic",
                    severity="critical",
                    message="منشور بلا موافقة لغوية",
                    lesson_id=lesson_id,
                    external_id=external_id,
                )
            )
        if not lesson.get("educational_approved"):
            issues.append(
                _issue(
                    code="published_without_educational",
                    severity="critical",
                    message="منشور بلا موافقة تربوية",
                    lesson_id=lesson_id,
                    external_id=external_id,
                )
            )

    counts = {s: 0 for s in SEVERITIES}
    for iss in issues:
        counts[iss["severity"]] = counts.get(iss["severity"], 0) + 1

    blocking = counts.get("critical", 0) + counts.get("high", 0)
    return {
        "lesson_id": lesson_id,
        "external_id": external_id,
        "title": lesson.get("title"),
        "category": lesson.get("category"),
        "category_id": category_id,
        "status": lesson.get("status"),
        "issue_count": len(issues),
        "blocking_count": blocking,
        "severity_counts": counts,
        "publish_blocked": blocking > 0,
        "issues": issues,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "ai_review": None,
        "disclaimer": "المراجعة الآلية تقريبية؛ الدقة اللغوية المضمونة تتطلب مراجعاً بشرياً.",
    }


def summarize_reports(reports: list[dict[str, Any]]) -> dict[str, Any]:
    by_code: dict[str, int] = {}
    blocking_lessons = 0
    for r in reports:
        if r.get("blocking_count", 0) > 0:
            blocking_lessons += 1
        for iss in r.get("issues") or []:
            by_code[iss["code"]] = by_code.get(iss["code"], 0) + 1
    return {
        "lesson_count": len(reports),
        "blocking_lessons": blocking_lessons,
        "clean_lessons": len(reports) - blocking_lessons,
        "issues_by_code": dict(sorted(by_code.items(), key=lambda x: -x[1])),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


async def advisory_ai_review(
    *,
    text: str,
    category_id: str | None,
    provider_chat,
) -> dict[str, Any]:
    """Optional advisory linguistic review via configured AI provider.

    Result must always be labeled advisory — never guaranteed accuracy.
    """
    prompt = (
        "راجع النص التعليمي العربي التالي كمراجع لغوي استشاري فقط. "
        "أعد JSON: {\"issues\":[{\"code\":str,\"severity\":\"low|medium|high\","
        "\"message\":str,\"suggested\":str}],\"notes\":str}. "
        "لا تدّعِ دقة لغوية مضمونة. الفئة: "
        f"{category_id or 'general'}.\n\nالنص:\n{text[:4000]}"
    )
    try:
        raw = await provider_chat(prompt)
        if isinstance(raw, dict):
            data = raw
        else:
            data = json.loads(str(raw))
        data["advisory"] = True
        data["ai_guaranteed"] = False
        return data
    except Exception as exc:  # noqa: BLE001 — advisory path must never break checker
        return {
            "advisory": True,
            "ai_guaranteed": False,
            "error": str(exc),
            "issues": [],
        }


def mandatory_codes_for_publish() -> set[str]:
    return {
        "missing_pages",
        "missing_title",
        "missing_lesson_objectives",
        "metadata_visible",
        "image_brief_visible",
        "hero_spoils_answers",
        "missing_correct_answer",
        "urdu_full_stop",
        "published_without_linguistic",
        "published_without_educational",
    }


def mandatory_codes_for_generation() -> set[str]:
    """Known architectural / Arabic integrity defects that must fail closed on AI output."""
    return mandatory_codes_for_publish() | {
        "story_looks_like_definitions",
        "story_mashed_paragraph",
        "incomplete_sentence",
        "template_mismatch",
        "pages_content_pages_mismatch",
        "flow_missing_page",
        "flow_missing_activity",
        "page_not_in_flow",
        "activity_not_in_flow",
    }


def blocks_publication(report: dict[str, Any]) -> tuple[bool, list[str]]:
    reasons = []
    for iss in report.get("issues") or []:
        if iss.get("severity") in ("critical", "high") or iss.get("code") in mandatory_codes_for_publish():
            reasons.append(f"{iss.get('code')}: {iss.get('message')}")
    return (len(reasons) > 0, reasons[:20])


def blocks_generation(report: dict[str, Any]) -> tuple[bool, list[str]]:
    """Stricter than publish: reject known defect patterns before draft persist."""
    blocked, reasons = blocks_publication(report)
    gen_codes = mandatory_codes_for_generation()
    for iss in report.get("issues") or []:
        code = iss.get("code")
        if code in gen_codes:
            line = f"{code}: {iss.get('message')}"
            if line not in reasons:
                reasons.append(line)
                blocked = True
    return (blocked, reasons[:20])
