"""Progressive learner profile questionnaire (full original specification).

Conditional screens — one question or small related group per step.
Parent-reported answers are never treated as verified academic results.
"""

from __future__ import annotations

from typing import Any

# Screen definitions. `when` is a list of {field, in|eq|not_eq|exists} conditions (AND).
QUESTIONNAIRE_VERSION = "arabic-v1"

SCREENS: list[dict[str, Any]] = [
    # --- Learner information ---
    {
        "id": "learner_kind",
        "group": "learner_info",
        "title_en": "Who is learning?",
        "title_ar": "من يتعلم؟",
        "fields": [
            {
                "id": "learner_kind",
                "type": "single_choice",
                "required": True,
                "label_en": "Is the learner a child or an adult?",
                "label_ar": "هل المتعلم طفل أم بالغ؟",
                "options": [
                    {"id": "child", "label_en": "Child", "label_ar": "طفل"},
                    {"id": "adult", "label_en": "Adult", "label_ar": "بالغ"},
                ],
            }
        ],
    },
    {
        "id": "age_years",
        "group": "learner_info",
        "title_en": "Age",
        "title_ar": "العمر",
        "when": [{"field": "learner_kind", "eq": "child"}],
        "fields": [
            {
                "id": "age_years",
                "type": "number",
                "required": True,
                "min": 4,
                "max": 16,
                "label_en": "Current age (years)",
                "label_ar": "العمر الحالي (بالسنوات)",
                "help_en": "Full date of birth is not required before registration.",
                "help_ar": "لا يُطلب تاريخ الميلاد الكامل قبل التسجيل.",
            }
        ],
    },
    {
        "id": "adult_age_note",
        "group": "learner_info",
        "title_en": "Adult learner",
        "title_ar": "متعلم بالغ",
        "when": [{"field": "learner_kind", "eq": "adult"}],
        "fields": [
            {
                "id": "adult_acknowledged",
                "type": "single_choice",
                "required": True,
                "label_en": "Adult assessment content may be limited. Continue?",
                "label_ar": "قد يكون محتوى تقييم البالغين محدودًا. هل تريد المتابعة؟",
                "options": [
                    {"id": "yes", "label_en": "Yes, continue", "label_ar": "نعم، متابعة"},
                    {"id": "no", "label_en": "Stop for now", "label_ar": "توقف الآن"},
                ],
            }
        ],
    },
    {
        "id": "country_language",
        "group": "learner_info",
        "title_en": "Location and language",
        "title_ar": "المكان واللغة",
        "fields": [
            {
                "id": "country_code",
                "type": "text",
                "required": False,
                "max_length": 2,
                "label_en": "Country of residence (optional)",
                "label_ar": "بلد الإقامة (اختياري)",
            },
            {
                "id": "preferred_language",
                "type": "single_choice",
                "required": True,
                "label_en": "Preferred interface language",
                "label_ar": "لغة الواجهة المفضلة",
                "options": [
                    {"id": "ar", "label_en": "Arabic", "label_ar": "العربية"},
                    {"id": "en", "label_en": "English", "label_ar": "الإنجليزية"},
                ],
            },
            {
                "id": "previous_arabic_experience",
                "type": "single_choice",
                "required": True,
                "label_en": "Previous Arabic learning experience",
                "label_ar": "خبرة سابقة في تعلم العربية",
                "options": [
                    {"id": "none", "label_en": "None", "label_ar": "لا شيء"},
                    {"id": "informal", "label_en": "Informal / at home", "label_ar": "غير رسمي / في البيت"},
                    {"id": "some_classes", "label_en": "Some classes", "label_ar": "بعض الحصص"},
                    {"id": "regular", "label_en": "Regular study", "label_ar": "دراسة منتظمة"},
                ],
            },
        ],
    },
    # --- Home language environment ---
    {
        "id": "home_language",
        "group": "home_language",
        "title_en": "Home language",
        "title_ar": "لغة البيت",
        "fields": [
            {
                "id": "main_home_language",
                "type": "single_choice",
                "required": True,
                "label_en": "What is the main language spoken at home?",
                "label_ar": "ما اللغة الأساسية في البيت؟",
                "options": [
                    {"id": "arabic", "label_en": "Arabic", "label_ar": "العربية"},
                    {"id": "english", "label_en": "English", "label_ar": "الإنجليزية"},
                    {"id": "other", "label_en": "Other", "label_ar": "أخرى"},
                    {"id": "mixed", "label_en": "Mixed", "label_ar": "مختلطة"},
                ],
            }
        ],
    },
    {
        "id": "family_arabic",
        "group": "home_language",
        "title_en": "Family Arabic",
        "title_ar": "عربية الأسرة",
        "fields": [
            {
                "id": "mother_speaks_arabic",
                "type": "single_choice",
                "required": True,
                "label_en": "Does the mother speak Arabic?",
                "label_ar": "هل تتكلم الأم العربية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "na", "label_en": "Not applicable", "label_ar": "لا ينطبق"},
                ],
            },
            {
                "id": "father_speaks_arabic",
                "type": "single_choice",
                "required": True,
                "label_en": "Does the father speak Arabic?",
                "label_ar": "هل يتكلم الأب العربية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "na", "label_en": "Not applicable", "label_ar": "لا ينطبق"},
                ],
            },
            {
                "id": "others_speak_arabic",
                "type": "single_choice",
                "required": True,
                "label_en": "Do other household members speak Arabic?",
                "label_ar": "هل يتكلم أفراد آخرون في البيت العربية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                ],
            },
        ],
    },
    {
        "id": "arabic_exposure",
        "group": "home_language",
        "title_en": "Arabic exposure",
        "title_ar": "التعرض للعربية",
        "fields": [
            {
                "id": "hear_arabic_frequency",
                "type": "single_choice",
                "required": True,
                "label_en": "How often does the learner hear Arabic?",
                "label_ar": "كم مرة يسمع المتعلم العربية؟",
                "options": [
                    {"id": "daily", "label_en": "Daily", "label_ar": "يوميًا"},
                    {"id": "weekly", "label_en": "Weekly", "label_ar": "أسبوعيًا"},
                    {"id": "rarely", "label_en": "Rarely", "label_ar": "نادرًا"},
                    {"id": "never", "label_en": "Never", "label_ar": "أبدًا"},
                ],
            },
            {
                "id": "speak_arabic_frequency",
                "type": "single_choice",
                "required": True,
                "label_en": "How often does the learner speak Arabic?",
                "label_ar": "كم مرة يتكلم المتعلم العربية؟",
                "options": [
                    {"id": "daily", "label_en": "Daily", "label_ar": "يوميًا"},
                    {"id": "weekly", "label_en": "Weekly", "label_ar": "أسبوعيًا"},
                    {"id": "rarely", "label_en": "Rarely", "label_ar": "نادرًا"},
                    {"id": "never", "label_en": "Never", "label_ar": "أبدًا"},
                ],
            },
            {
                "id": "understands_conversations",
                "type": "single_choice",
                "required": True,
                "label_en": "Does the learner understand Arabic conversations?",
                "label_ar": "هل يفهم المتعلم المحادثات بالعربية؟",
                "options": [
                    {"id": "well", "label_en": "Well", "label_ar": "جيدًا"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "little", "label_en": "A little", "label_ar": "قليلًا"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
            {
                "id": "arabic_variety",
                "type": "single_choice",
                "required": True,
                "label_en": "Exposure to MSA, dialects, or both?",
                "label_ar": "التعرض للفصحى أم اللهجات أم كليهما؟",
                "options": [
                    {"id": "msa", "label_en": "Modern Standard Arabic", "label_ar": "العربية الفصحى"},
                    {"id": "dialect", "label_en": "Spoken dialects", "label_ar": "اللهجات المحكية"},
                    {"id": "both", "label_en": "Both", "label_ar": "كلاهما"},
                    {"id": "unsure", "label_en": "Not sure", "label_ar": "غير متأكد"},
                ],
            },
            {
                "id": "instruction_language",
                "type": "single_choice",
                "required": True,
                "label_en": "Language for learning instructions",
                "label_ar": "لغة تعليمات التعلم",
                "options": [
                    {"id": "ar", "label_en": "Arabic", "label_ar": "العربية"},
                    {"id": "en", "label_en": "English", "label_ar": "الإنجليزية"},
                    {"id": "both", "label_en": "Both", "label_ar": "كلاهما"},
                ],
            },
        ],
    },
    # --- Existing Arabic skills (parent-reported, not verified) ---
    {
        "id": "reported_skills",
        "group": "reported_skills",
        "title_en": "Reported Arabic skills",
        "title_ar": "مهارات عربية مبلغ عنها",
        "note_en": "Parent-reported information, not verified academic results.",
        "note_ar": "معلومات يبلغ عنها ولي الأمر وليست نتائج أكاديمية موثقة.",
        "fields": [
            {
                "id": "can_recognise_letters",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Recognise Arabic letters",
                "label_ar": "تمييز الحروف العربية",
            },
            {
                "id": "can_recognise_letter_positions",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Recognise letters in different positions",
                "label_ar": "تمييز الحروف في مواضع مختلفة",
            },
            {
                "id": "can_understand_vowels",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Understand Arabic vowel marks",
                "label_ar": "فهم الحركات والتشكيل",
            },
            {
                "id": "can_read_words",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Read individual words",
                "label_ar": "قراءة الكلمات منفردة",
            },
            {
                "id": "can_read_sentences",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Read complete sentences",
                "label_ar": "قراءة جمل كاملة",
            },
            {
                "id": "can_understand_stories",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Understand short stories",
                "label_ar": "فهم قصص قصيرة",
            },
            {
                "id": "can_write_letters_words",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Write Arabic letters and words",
                "label_ar": "كتابة الحروف والكلمات",
            },
            {
                "id": "can_understand_spoken",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Understand spoken Arabic",
                "label_ar": "فهم العربية المنطوقة",
            },
            {
                "id": "can_speak_independently",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Speak Arabic independently",
                "label_ar": "التحدث بالعربية باستقلالية",
            },
            {
                "id": "can_understand_basic_grammar",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Understand basic Arabic grammar",
                "label_ar": "فهم أساسيات النحو",
            },
        ],
    },
    # --- Learning assistance ---
    {
        "id": "assistance",
        "group": "assistance",
        "title_en": "Learning assistance",
        "title_ar": "المساعدة في التعلم",
        "fields": [
            {
                "id": "studies_independently",
                "type": "single_choice",
                "required": True,
                "label_en": "Will the learner study independently?",
                "label_ar": "هل سيدرس المتعلم باستقلالية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "mostly", "label_en": "Mostly", "label_ar": "في الغالب"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
            {
                "id": "adult_assistance_available",
                "type": "single_choice",
                "required": True,
                "label_en": "Will a parent or another adult provide assistance?",
                "label_ar": "هل سيساعد ولي أمر أو بالغ آخر؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "sometimes", "label_en": "Sometimes", "label_ar": "أحيانًا"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
        ],
    },
    {
        "id": "assistant_skills",
        "group": "assistance",
        "title_en": "Assistant skills",
        "title_ar": "مهارات المساعد",
        "when": [{"field": "adult_assistance_available", "in": ["yes", "sometimes"]}],
        "fields": [
            {
                "id": "assistant_speaks_arabic",
                "type": "single_choice",
                "required": True,
                "label_en": "Does the assisting person speak Arabic?",
                "label_ar": "هل يتكلم المساعد العربية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
            {
                "id": "assistant_reads_writes_arabic",
                "type": "single_choice",
                "required": True,
                "label_en": "Can the assisting person read and write Arabic?",
                "label_ar": "هل يستطيع المساعد قراءة العربية وكتابتها؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
            {
                "id": "assistance_frequency",
                "type": "single_choice",
                "required": True,
                "label_en": "How frequently will assistance be available?",
                "label_ar": "ما مدى توفر المساعدة؟",
                "options": [
                    {"id": "every_session", "label_en": "Every session", "label_ar": "كل حصة"},
                    {"id": "most_sessions", "label_en": "Most sessions", "label_ar": "معظم الحصص"},
                    {"id": "occasional", "label_en": "Occasional", "label_ar": "أحيانًا"},
                ],
            },
        ],
    },
    # --- Goals and availability ---
    {
        "id": "learning_goals",
        "group": "goals",
        "title_en": "Learning goals",
        "title_ar": "أهداف التعلم",
        "fields": [
            {
                "id": "learning_goals",
                "type": "multi_choice",
                "required": True,
                "label_en": "Main learning goals",
                "label_ar": "أهداف التعلم الرئيسية",
                "options": [
                    {"id": "reading", "label_en": "Reading", "label_ar": "القراءة"},
                    {"id": "writing", "label_en": "Writing", "label_ar": "الكتابة"},
                    {"id": "vocabulary", "label_en": "Vocabulary", "label_ar": "المفردات"},
                    {"id": "speaking", "label_en": "Speaking", "label_ar": "التحدث"},
                    {"id": "listening", "label_en": "Listening", "label_ar": "الاستماع"},
                    {"id": "grammar", "label_en": "Grammar", "label_ar": "النحو"},
                    {"id": "comprehensive", "label_en": "Comprehensive Arabic", "label_ar": "تعلم عربي شامل"},
                ],
            }
        ],
    },
    {
        "id": "availability",
        "group": "goals",
        "title_en": "Study availability",
        "title_ar": "أوقات الدراسة",
        "fields": [
            {
                "id": "study_days",
                "type": "multi_choice",
                "required": True,
                "label_en": "Which days are available for studying?",
                "label_ar": "أي الأيام متاحة للدراسة؟",
                "options": [
                    {"id": "mon", "label_en": "Monday", "label_ar": "الإثنين"},
                    {"id": "tue", "label_en": "Tuesday", "label_ar": "الثلاثاء"},
                    {"id": "wed", "label_en": "Wednesday", "label_ar": "الأربعاء"},
                    {"id": "thu", "label_en": "Thursday", "label_ar": "الخميس"},
                    {"id": "fri", "label_en": "Friday", "label_ar": "الجمعة"},
                    {"id": "sat", "label_en": "Saturday", "label_ar": "السبت"},
                    {"id": "sun", "label_en": "Sunday", "label_ar": "الأحد"},
                ],
            },
            {
                "id": "session_minutes",
                "type": "single_choice",
                "required": True,
                "label_en": "Minutes per session",
                "label_ar": "دقائق لكل حصة",
                "options": [
                    {"id": "15", "label_en": "15 minutes", "label_ar": "١٥ دقيقة"},
                    {"id": "20", "label_en": "20 minutes", "label_ar": "٢٠ دقيقة"},
                    {"id": "30", "label_en": "30 minutes", "label_ar": "٣٠ دقيقة"},
                    {"id": "45", "label_en": "45 minutes", "label_ar": "٤٥ دقيقة"},
                    {"id": "60", "label_en": "60 minutes", "label_ar": "٦٠ دقيقة"},
                ],
            },
            {
                "id": "learning_pace",
                "type": "single_choice",
                "required": True,
                "label_en": "Preferred learning pace",
                "label_ar": "وتيرة التعلم المفضلة",
                "options": [
                    {"id": "gentle", "label_en": "Gentle", "label_ar": "هادئة"},
                    {"id": "steady", "label_en": "Steady", "label_ar": "ثابتة"},
                    {"id": "intensive", "label_en": "Intensive", "label_ar": "مكثفة"},
                ],
            },
        ],
    },
]

YES_NO_SOMEWHAT = [
    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
    {"id": "no", "label_en": "No", "label_ar": "لا"},
]


def _expand_field(field: dict[str, Any]) -> dict[str, Any]:
    f = dict(field)
    if f.get("type") == "yes_no_somewhat":
        f["type"] = "single_choice"
        f["options"] = YES_NO_SOMEWHAT
    return f


def _when_match(when: list[dict[str, Any]] | None, answers: dict[str, Any]) -> bool:
    if not when:
        return True
    for cond in when:
        field = cond["field"]
        val = answers.get(field)
        if "eq" in cond and val != cond["eq"]:
            return False
        if "not_eq" in cond and val == cond["not_eq"]:
            return False
        if "in" in cond and val not in cond["in"]:
            return False
        if cond.get("exists") and (val is None or val == "" or val == []):
            return False
    return True


def visible_screens(answers: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for screen in SCREENS:
        if not _when_match(screen.get("when"), answers):
            continue
        item = {
            "id": screen["id"],
            "group": screen["group"],
            "title_en": screen["title_en"],
            "title_ar": screen["title_ar"],
            "fields": [_expand_field(f) for f in screen["fields"]],
        }
        if screen.get("note_en"):
            item["note_en"] = screen["note_en"]
            item["note_ar"] = screen.get("note_ar")
        out.append(item)
    return out


def next_screen(answers: dict[str, Any], current_id: str | None) -> dict[str, Any] | None:
    screens = visible_screens(answers)
    if not screens:
        return None
    if current_id is None:
        return screens[0]
    ids = [s["id"] for s in screens]
    if current_id not in ids:
        return screens[0]
    idx = ids.index(current_id)
    if idx + 1 >= len(screens):
        return None
    return screens[idx + 1]


class FieldValidationError(ValueError):
    """Validation error tied to a questionnaire field id + bilingual messages."""

    def __init__(
        self,
        field_id: str,
        message_en: str,
        message_ar: str | None = None,
        code: str = "invalid_field",
    ) -> None:
        super().__init__(message_en)
        self.field_id = field_id
        self.message_en = message_en
        self.message_ar = message_ar or message_en
        self.code = code

    def as_detail(self) -> dict[str, Any]:
        return {
            "code": self.code,
            "field": self.field_id,
            "message": self.message_en,
            "message_en": self.message_en,
            "message_ar": self.message_ar,
        }


def _field_labels(field: dict[str, Any]) -> tuple[str, str]:
    label_en = str(field.get("label_en") or field.get("id") or "this question")
    label_ar = str(field.get("label_ar") or label_en)
    return label_en, label_ar


def validate_screen_answers(screen: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    for field in screen["fields"]:
        fid = field["id"]
        required = bool(field.get("required"))
        label_en, label_ar = _field_labels(field)
        raw = payload.get(fid)
        if raw is None or raw == "" or raw == []:
            if required:
                raise FieldValidationError(
                    fid,
                    f"Please answer: {label_en}",
                    f"يرجى الإجابة عن: {label_ar}",
                    code="missing_field",
                )
            continue
        ftype = field["type"]
        if ftype == "number":
            try:
                num = int(raw)
            except (TypeError, ValueError) as exc:
                raise FieldValidationError(
                    fid,
                    f"Enter a valid number for: {label_en}",
                    f"أدخل رقمًا صالحًا لـ: {label_ar}",
                ) from exc
            if "min" in field and num < field["min"]:
                raise FieldValidationError(
                    fid,
                    f"{label_en} is below the minimum ({field['min']})",
                    f"{label_ar} أقل من الحد الأدنى ({field['min']})",
                )
            if "max" in field and num > field["max"]:
                raise FieldValidationError(
                    fid,
                    f"{label_en} is above the maximum ({field['max']})",
                    f"{label_ar} أعلى من الحد الأقصى ({field['max']})",
                )
            cleaned[fid] = num
        elif ftype == "multi_choice":
            if not isinstance(raw, list) or not raw:
                raise FieldValidationError(
                    fid,
                    f"Please choose at least one option for: {label_en}",
                    f"يرجى اختيار خيار واحد على الأقل لـ: {label_ar}",
                    code="missing_field",
                )
            allowed = {o["id"] for o in field.get("options") or []}
            if any(x not in allowed for x in raw):
                raise FieldValidationError(
                    fid,
                    f"Invalid option for: {label_en}",
                    f"خيار غير صالح لـ: {label_ar}",
                )
            cleaned[fid] = list(raw)
        elif ftype == "single_choice":
            allowed = {o["id"] for o in field.get("options") or []}
            if raw not in allowed:
                raise FieldValidationError(
                    fid,
                    f"Please choose a valid option for: {label_en}",
                    f"يرجى اختيار خيار صالح لـ: {label_ar}",
                )
            cleaned[fid] = raw
        elif ftype == "text":
            text = str(raw).strip()
            max_len = int(field.get("max_length") or 200)
            cleaned[fid] = text[:max_len]
        else:
            cleaned[fid] = raw
    return cleaned


def questionnaire_complete(answers: dict[str, Any]) -> bool:
    return next_screen(answers, _last_answered_screen_id(answers)) is None and bool(answers)


def _last_answered_screen_id(answers: dict[str, Any]) -> str | None:
    """Find the last visible screen whose required fields are all present."""
    last = None
    for screen in visible_screens(answers):
        required = [f["id"] for f in screen["fields"] if f.get("required")]
        if all(rid in answers for rid in required):
            last = screen["id"]
        else:
            break
    return last


def age_band_from_answers(answers: dict[str, Any]) -> str | None:
    kind = answers.get("learner_kind")
    if kind == "adult":
        return "adult"
    age = answers.get("age_years")
    if not isinstance(age, int):
        return None
    if 4 <= age <= 6:
        return "4-6"
    if 7 <= age <= 9:
        return "7-9"
    if 10 <= age <= 12:
        return "10-12"
    if 13 <= age <= 16:
        return "13-16"
    if age > 16:
        return "adult"
    return None


def estimated_start_difficulty(answers: dict[str, Any]) -> int:
    """Heuristic starting difficulty 1–3 from parent-reported skills (not verified)."""
    skill_fields = [
        "can_recognise_letters",
        "can_recognise_letter_positions",
        "can_understand_vowels",
        "can_read_words",
        "can_read_sentences",
        "can_understand_stories",
        "can_write_letters_words",
        "can_understand_spoken",
        "can_speak_independently",
        "can_understand_basic_grammar",
    ]
    score = 0
    for f in skill_fields:
        v = answers.get(f)
        if v == "yes":
            score += 2
        elif v == "somewhat":
            score += 1
    exp = answers.get("previous_arabic_experience")
    if exp == "regular":
        score += 3
    elif exp == "some_classes":
        score += 2
    elif exp == "informal":
        score += 1
    # Map to 1–3
    if score <= 6:
        return 1
    if score <= 14:
        return 2
    return 3


def public_questionnaire_meta() -> dict[str, Any]:
    return {
        "version": QUESTIONNAIRE_VERSION,
        "screen_count": len(SCREENS),
        "note_en": "Parent-reported answers are not verified academic results.",
        "note_ar": "إجابات ولي الأمر ليست نتائج أكاديمية موثقة.",
    }
