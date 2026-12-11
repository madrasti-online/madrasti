"""Public website locales (24). Portals remain EN/AR only."""

from __future__ import annotations

PUBLIC_LOCALES: list[str] = [
    "ar",
    "en",
    "fr",
    "de",
    "nl",
    "sv",
    "nb",
    "da",
    "fi",
    "es",
    "it",
    "pt",
    "pl",
    "ru",
    "uk",
    "bs",
    "sq",
    "tr",
    "ur",
    "fa",
    "bn",
    "so",
    "id",
    "ms",
]

PUBLIC_LOCALE_SET = set(PUBLIC_LOCALES)

PUBLIC_LOCALE_META: dict[str, dict[str, str]] = {
    "ar": {"nativeName": "العربية", "dir": "rtl", "englishName": "Arabic"},
    "en": {"nativeName": "English", "dir": "ltr", "englishName": "English"},
    "fr": {"nativeName": "Français", "dir": "ltr", "englishName": "French"},
    "de": {"nativeName": "Deutsch", "dir": "ltr", "englishName": "German"},
    "nl": {"nativeName": "Nederlands", "dir": "ltr", "englishName": "Dutch"},
    "sv": {"nativeName": "Svenska", "dir": "ltr", "englishName": "Swedish"},
    "nb": {"nativeName": "Norsk", "dir": "ltr", "englishName": "Norwegian Bokmål"},
    "da": {"nativeName": "Dansk", "dir": "ltr", "englishName": "Danish"},
    "fi": {"nativeName": "Suomi", "dir": "ltr", "englishName": "Finnish"},
    "es": {"nativeName": "Español", "dir": "ltr", "englishName": "Spanish"},
    "it": {"nativeName": "Italiano", "dir": "ltr", "englishName": "Italian"},
    "pt": {"nativeName": "Português", "dir": "ltr", "englishName": "Portuguese"},
    "pl": {"nativeName": "Polski", "dir": "ltr", "englishName": "Polish"},
    "ru": {"nativeName": "Русский", "dir": "ltr", "englishName": "Russian"},
    "uk": {"nativeName": "Українська", "dir": "ltr", "englishName": "Ukrainian"},
    "bs": {"nativeName": "Bosanski", "dir": "ltr", "englishName": "Bosnian"},
    "sq": {"nativeName": "Shqip", "dir": "ltr", "englishName": "Albanian"},
    "tr": {"nativeName": "Türkçe", "dir": "ltr", "englishName": "Turkish"},
    "ur": {"nativeName": "اردو", "dir": "rtl", "englishName": "Urdu"},
    "fa": {"nativeName": "فارسی", "dir": "rtl", "englishName": "Persian"},
    "bn": {"nativeName": "বাংলা", "dir": "ltr", "englishName": "Bengali"},
    "so": {"nativeName": "Soomaali", "dir": "ltr", "englishName": "Somali"},
    "id": {"nativeName": "Bahasa Indonesia", "dir": "ltr", "englishName": "Indonesian"},
    "ms": {"nativeName": "Bahasa Melayu", "dir": "ltr", "englishName": "Malay"},
}

RTL_PUBLIC_LOCALES = {"ar", "ur", "fa"}
DEFAULT_PUBLIC_LOCALE = "en"

ALIAS_EXACT: dict[str, str] = {
    "ar": "ar",
    "en": "en",
    "fr": "fr",
    "de": "de",
    "nl": "nl",
    "sv": "sv",
    "nb": "nb",
    "nn": "nb",
    "no": "nb",
    "da": "da",
    "fi": "fi",
    "es": "es",
    "it": "it",
    "pt": "pt",
    "pl": "pl",
    "ru": "ru",
    "uk": "uk",
    "bs": "bs",
    "sq": "sq",
    "tr": "tr",
    "ur": "ur",
    "fa": "fa",
    "bn": "bn",
    "so": "so",
    "id": "id",
    "ms": "ms",
    "fr-be": "fr",
    "nl-be": "nl",
    "de-be": "de",
    "de-ch": "de",
    "fr-ch": "fr",
    "it-ch": "it",
    "gsw": "de",
    "pt-br": "pt",
    "pt-pt": "pt",
    "en-gb": "en",
    "en-us": "en",
    "nb-no": "nb",
    "nn-no": "nb",
}


def is_public_locale(value: str | None) -> bool:
    return bool(value) and value in PUBLIC_LOCALE_SET


def match_public_locale_tag(tag: str) -> str | None:
    raw = (tag or "").strip().lower().replace("_", "-")
    if not raw:
        return None
    if raw in ALIAS_EXACT:
        return ALIAS_EXACT[raw]
    primary = raw.split("-", 1)[0]
    if primary.startswith("zh"):
        return DEFAULT_PUBLIC_LOCALE
    if primary in ALIAS_EXACT:
        return ALIAS_EXACT[primary]
    if primary == "no":
        return "nb"
    return None


def detect_public_locale(header: str | None) -> str:
    if not header:
        return DEFAULT_PUBLIC_LOCALE
    for part in header.split(","):
        tag = part.split(";", 1)[0].strip()
        matched = match_public_locale_tag(tag)
        if matched:
            return matched
    return DEFAULT_PUBLIC_LOCALE


def with_public_locale(locale: str, path: str = "/") -> str:
    clean = path if path.startswith("/") else f"/{path}"
    if clean == "/":
        return f"/{locale}"
    return f"/{locale}{clean}"
