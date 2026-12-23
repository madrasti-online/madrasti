"""Teaching catalog discovery: visibility, labels, and school/tutor language."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ops import TeachingCatalogOption

ARABIC_COUNTRIES = {
    "AE",
    "BH",
    "DJ",
    "DZ",
    "EG",
    "IQ",
    "JO",
    "KM",
    "KW",
    "LB",
    "LY",
    "MA",
    "MR",
    "OM",
    "PS",
    "QA",
    "SA",
    "SD",
    "SO",
    "SY",
    "TN",
    "YE",
}

COUNTRY_LANGUAGE = {
    "GB": "English",
    "US": "English",
    "IE": "English",
    "AU": "English",
    "CA": "English",
    "NZ": "English",
    "TR": "Turkish",
    "FR": "French",
    "BE": "French",
    "DE": "German",
    "AT": "German",
    "CH": "German",
    "PK": "Urdu",
}

HIDDEN_DISCOVERY_CODES = {"other", "others"}

# Missing homepage / search / interest options. Inserted inactive so admin can turn them on.
DISCOVERY_SUBJECTS: list[tuple[str, str, str]] = [
    ("school-support", "School Support", "الدعم المدرسي"),
    ("private-lessons", "Private Lessons", "دروس خاصة"),
    ("group-classes", "Group Classes", "حصص جماعية"),
    ("books", "Books", "كتب"),
    ("educational-gifts", "Educational Gifts", "هدايا تعليمية"),
    ("hifz", "Hifz", "الحفظ"),
    ("weekend-schools", "Weekend Schools", "مدارس نهاية الأسبوع"),
    ("gcse-arabic", "GCSE Arabic", "العربية للشهادة العامة"),
    ("quran-classes", "Quran classes", "حصص القرآن"),
    ("arabic-for-children", "Arabic for children", "العربية للأطفال"),
    ("turkish-lessons", "Turkish lessons", "دروس التركية"),
]

LABEL_AR = {
    "language": {
        "english": "الإنجليزية",
        "arabic": "العربية",
        "turkish": "التركية",
        "french": "الفرنسية",
        "urdu": "الأردية",
        "german": "الألمانية",
        "others": "أخرى",
    },
    "subject": {
        "quran": "القرآن الكريم",
        "tajweed": "التجويد",
        "qaida": "القاعدة النورانية",
        "arabic": "العربية",
        "islamic-studies": "الدراسات الإسلامية",
        "maths": "الرياضيات",
        "english": "الإنجليزية",
        "science": "العلوم",
        "turkish": "التركية",
        "french": "الفرنسية",
        "urdu": "الأردية",
        "other": "أخرى",
        "school-support": "الدعم المدرسي",
        "private-lessons": "دروس خاصة",
        "group-classes": "حصص جماعية",
        "books": "كتب",
        "educational-gifts": "هدايا تعليمية",
        "hifz": "الحفظ",
        "weekend-schools": "مدارس نهاية الأسبوع",
        "gcse-arabic": "العربية للشهادة العامة",
        "quran-classes": "حصص القرآن",
        "arabic-for-children": "العربية للأطفال",
        "turkish-lessons": "دروس التركية",
    },
    "age_group": {
        "4-6": "٤–٦",
        "7-11": "٧–١١",
        "12-16": "١٢–١٦",
        "17plus": "١٧+",
        "17+": "١٧+",
        "adults": "البالغون",
    },
    "level": {
        "beginner": "مبتدئ",
        "intermediate": "متوسط",
        "advanced": "متقدم",
        "gcse": "الشهادة العامة",
        "a-level": "المستوى المتقدم",
    },
    "teaching_type": {
        "1-to-1": "فردي",
        "small-group": "مجموعة صغيرة",
        "large-group": "مجموعة كبيرة",
        "semester-course": "دورة فصلية",
    },
}


def slug_code(label: str) -> str:
    text = (label or "").strip().lower()
    text = text.replace("–", "-").replace("+", "plus").replace(" ", "-").replace("/", "-")
    text = re.sub(r"[^a-z0-9\-]+", "", text)
    return text[:64] or "option"


def details_dict(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def _as_list(value: Any) -> list[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(item).strip() for item in value if str(item).strip()]
    text = str(value).strip()
    if not text:
        return []
    return [part.strip() for part in re.split(r"[,،]", text) if part.strip()]


def is_arabic_language(value: str | None) -> bool:
    text = (value or "").strip().lower()
    return text in {"ar", "arabic", "العربية", "عربي"} or "arab" in text


def country_language(country_code: str | None) -> str | None:
    code = (country_code or "").strip().upper()
    if not code:
        return None
    if code in ARABIC_COUNTRIES:
        return "Arabic"
    return COUNTRY_LANGUAGE.get(code)


def school_languages(details_json: str | None, country_code: str | None) -> list[str]:
    data = details_dict(details_json)
    langs: list[str] = []
    for key in ("defaultLang", "extraLangs", "languages", "teachLangs"):
        for item in _as_list(data.get(key)):
            if item not in langs:
                langs.append(item)
    if not langs:
        mapped = country_language(country_code)
        if mapped:
            langs.append(mapped)
    return langs


LANGUAGE_SUBJECTS = {
    "arabic": "Arabic",
    "english": "English",
    "turkish": "Turkish",
    "french": "French",
    "urdu": "Urdu",
    "german": "German",
    "quran": "Quran",
    "العربية": "Arabic",
    "الإنجليزية": "English",
}


def tutor_languages(details_json: str | None, country_code: str | None, subjects: str | None = None) -> list[str]:
    data = details_dict(details_json)
    langs: list[str] = []
    for key in ("teachLangs", "otherLangs", "prefLang", "languages"):
        for item in _as_list(data.get(key)):
            if item not in langs:
                langs.append(item)
    if not langs:
        for part in _as_list(subjects):
            mapped = LANGUAGE_SUBJECTS.get(normalize_token(part))
            if mapped and mapped not in langs:
                langs.append(mapped)
    if not langs:
        mapped = country_language(country_code)
        if mapped:
            langs.append(mapped)
    return langs


def display_lang(
    *,
    ui_lang: str | None,
    country_code: str | None,
    languages: list[str] | None,
) -> str:
    if (ui_lang or "").strip().lower() == "ar":
        return "ar"
    if any(is_arabic_language(item) for item in (languages or [])):
        return "ar"
    if (country_code or "").strip().upper() in ARABIC_COUNTRIES:
        return "ar"
    return "en"


def option_label(row: TeachingCatalogOption, lang: str) -> str:
    if lang == "ar" and (row.label_ar or "").strip():
        return row.label_ar.strip()
    return row.label


def discovery_visible(row: TeachingCatalogOption) -> bool:
    return bool(row.is_active) and row.code not in HIDDEN_DISCOVERY_CODES


def normalize_token(value: str | None) -> str:
    return re.sub(r"\s+", " ", (value or "").strip().lower())


def catalog_match(row: TeachingCatalogOption, query: str | None) -> bool:
    needle = normalize_token(query)
    if not needle:
        return True
    tokens = {
        normalize_token(row.code),
        normalize_token(row.label),
        normalize_token(row.label_ar),
        normalize_token(row.code.replace("-", " ")),
    }
    return needle in tokens or any(needle in token or token in needle for token in tokens if token)


def language_match(languages: list[str], query: str | None, catalog: list[TeachingCatalogOption] | None = None) -> bool:
    needle = normalize_token(query)
    if not needle or needle in {"any", "any language"}:
        return True
    wanted = {needle}
    for row in catalog or []:
        if catalog_match(row, query):
            wanted.update(
                {
                    normalize_token(row.code),
                    normalize_token(row.label),
                    normalize_token(row.label_ar),
                }
            )
    have = {normalize_token(item) for item in languages}
    return bool(have & wanted) or any(is_arabic_language(item) and is_arabic_language(query) for item in languages)


async def ensure_teaching_catalog(db: AsyncSession) -> None:
    """Insert missing discovery subjects as hidden. Never flips existing visibility."""
    rows = (await db.execute(select(TeachingCatalogOption))).scalars().all()
    by_key = {(row.category, row.code): row for row in rows}
    by_label = {(row.category, normalize_token(row.label)): row for row in rows}
    changed = False

    max_subject_order = max((row.sort_order for row in rows if row.category == "subject"), default=100)
    for index, (code, label, label_ar) in enumerate(DISCOVERY_SUBJECTS, start=1):
        existing = by_key.get(("subject", code)) or by_label.get(("subject", normalize_token(label)))
        if existing is None:
            max_subject_order += 10
            row = TeachingCatalogOption(
                category="subject",
                label=label,
                label_ar=label_ar,
                code=code,
                is_active=False,
                sort_order=max_subject_order,
            )
            db.add(row)
            by_key[("subject", code)] = row
            changed = True
        elif not (existing.label_ar or "").strip():
            existing.label_ar = label_ar
            changed = True

    for row in rows:
        wanted = (LABEL_AR.get(row.category) or {}).get(row.code)
        if wanted and not (row.label_ar or "").strip():
            row.label_ar = wanted
            changed = True

    if changed:
        await db.commit()


async def active_options(db: AsyncSession, category: str | None = None) -> list[TeachingCatalogOption]:
    stmt = select(TeachingCatalogOption).where(TeachingCatalogOption.is_active.is_(True))
    if category:
        stmt = stmt.where(TeachingCatalogOption.category == category)
    stmt = stmt.order_by(TeachingCatalogOption.sort_order, TeachingCatalogOption.label)
    return list((await db.execute(stmt)).scalars().all())


async def catalog_by_code(db: AsyncSession, category: str) -> dict[str, TeachingCatalogOption]:
    rows = (
        await db.execute(select(TeachingCatalogOption).where(TeachingCatalogOption.category == category))
    ).scalars().all()
    return {row.code: row for row in rows}


def visible_subject_rows(
    teaching_rows: list[dict],
    catalog: dict[str, TeachingCatalogOption],
) -> list[dict]:
    out: list[dict] = []
    for item in teaching_rows:
        if not isinstance(item, dict):
            continue
        code = str(item.get("subject_code") or "").strip().lower()
        opt = catalog.get(code)
        if opt is None or not opt.is_active:
            continue
        out.append(
            {
                "subject_code": code,
                "label": opt.label,
                "label_ar": opt.label_ar,
                "days": [str(day) for day in (item.get("days") or [])],
            }
        )
    return out


def school_matches_subject(
    *,
    teaching_rows: list[dict],
    catalog: dict[str, TeachingCatalogOption],
    query: str | None,
    name: str | None = None,
    description: str | None = None,
) -> bool:
    needle = normalize_token(query)
    if not needle or needle in {"any", "any subject"}:
        return True
    visible = visible_subject_rows(teaching_rows, catalog)
    if teaching_rows:
        for item in visible:
            opt = catalog.get(item["subject_code"])
            if opt and catalog_match(opt, query):
                return True
        return False
    blob = normalize_token(f"{name or ''} {description or ''}")
    if needle in blob:
        return True
    for opt in catalog.values():
        if opt.is_active and catalog_match(opt, query) and (
            normalize_token(opt.label) in blob or normalize_token(opt.code.replace("-", " ")) in blob
        ):
            return True
    return False


def visible_tutor_subjects(
    subjects: str | None,
    catalog: dict[str, TeachingCatalogOption],
    lang: str,
) -> list[str]:
    parts = _as_list(subjects)
    if not parts:
        return []
    active = [row for row in catalog.values() if row.is_active]
    out: list[str] = []
    for part in parts:
        matched = next((row for row in active if catalog_match(row, part)), None)
        if matched is None:
            # Keep free-text subjects that are not catalog options.
            known = next((row for row in catalog.values() if catalog_match(row, part)), None)
            if known is None:
                if part not in out:
                    out.append(part)
            continue
        label = option_label(matched, lang)
        if label not in out:
            out.append(label)
    return out


def tutor_matches_subject(subjects: str | None, catalog: dict[str, TeachingCatalogOption], query: str | None) -> bool:
    needle = normalize_token(query)
    if not needle or needle in {"any", "any subject"}:
        return True
    visible = visible_tutor_subjects(subjects, catalog, "en")
    if not visible and _as_list(subjects):
        return False
    for part in visible:
        if needle in normalize_token(part):
            return True
        matched = next((row for row in catalog.values() if row.is_active and catalog_match(row, part)), None)
        if matched and catalog_match(matched, query):
            return True
    for row in catalog.values():
        if row.is_active and catalog_match(row, query):
            if any(catalog_match(row, part) for part in _as_list(subjects)):
                return True
    return False


def school_hidden_from_discovery(teaching_rows: list[dict], catalog: dict[str, TeachingCatalogOption]) -> bool:
    if not teaching_rows:
        return False
    return not visible_subject_rows(teaching_rows, catalog)


def tutor_hidden_from_discovery(subjects: str | None, catalog: dict[str, TeachingCatalogOption]) -> bool:
    parts = _as_list(subjects)
    if not parts:
        return False
    return not visible_tutor_subjects(subjects, catalog, "en")
