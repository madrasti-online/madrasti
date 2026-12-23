from types import SimpleNamespace

from app.services.teaching_catalog import (
    DISCOVERY_SUBJECTS,
    catalog_match,
    display_lang,
    language_match,
    school_hidden_from_discovery,
    school_languages,
    school_matches_subject,
    tutor_hidden_from_discovery,
    tutor_languages,
    visible_subject_rows,
    visible_tutor_subjects,
)


def _opt(**kwargs):
    defaults = {
        "code": "arabic",
        "label": "Arabic",
        "label_ar": "العربية",
        "is_active": True,
        "category": "subject",
    }
    defaults.update(kwargs)
    return SimpleNamespace(**defaults)


def test_discovery_subjects_are_the_missing_homepage_options() -> None:
    codes = {code for code, _label, _ar in DISCOVERY_SUBJECTS}
    assert "school-support" in codes
    assert "private-lessons" in codes
    assert "group-classes" in codes
    assert "books" in codes
    assert "educational-gifts" in codes
    assert all(label_ar for _code, _label, label_ar in DISCOVERY_SUBJECTS)


def test_display_lang_uses_school_location_and_tutor_language() -> None:
    assert display_lang(ui_lang="en", country_code="SA", languages=["English"]) == "ar"
    assert display_lang(ui_lang="en", country_code="GB", languages=["Arabic"]) == "ar"
    assert display_lang(ui_lang="en", country_code="GB", languages=["English"]) == "en"
    assert display_lang(ui_lang="ar", country_code="GB", languages=["English"]) == "ar"


def test_school_and_tutor_languages_fall_back_to_location() -> None:
    assert school_languages('{"defaultLang":"Arabic"}', "GB") == ["Arabic"]
    assert school_languages(None, "SA") == ["Arabic"]
    assert tutor_languages('{"teachLangs":["Arabic","English"]}', "GB") == ["Arabic", "English"]
    assert tutor_languages(None, "GB", "Arabic, Quran") == ["Arabic", "Quran"]
    assert tutor_languages(None, "TR") == ["Turkish"]
    assert display_lang(ui_lang="en", country_code="GB", languages=tutor_languages(None, "GB", "Arabic, Quran")) == "ar"


def test_hidden_catalog_subjects_stay_off_public_discovery() -> None:
    catalog = {
        "arabic": _opt(),
        "maths": _opt(code="maths", label="Maths", label_ar="الرياضيات", is_active=False),
    }
    teaching = [
        {"subject_code": "arabic", "days": ["sat"]},
        {"subject_code": "maths", "days": ["sun"]},
    ]
    visible = visible_subject_rows(teaching, catalog)
    assert [row["subject_code"] for row in visible] == ["arabic"]
    assert school_matches_subject(teaching_rows=teaching, catalog=catalog, query="arabic")
    assert not school_matches_subject(teaching_rows=teaching, catalog=catalog, query="maths")
    assert school_hidden_from_discovery([{"subject_code": "maths", "days": ["sun"]}], catalog)
    assert not school_hidden_from_discovery(teaching, catalog)


def test_tutor_subjects_follow_active_catalog_and_language() -> None:
    catalog = {
        "quran": _opt(code="quran", label="Quran", label_ar="القرآن الكريم"),
        "maths": _opt(code="maths", label="Maths", label_ar="الرياضيات", is_active=False),
    }
    assert visible_tutor_subjects("Quran, Maths", catalog, "en") == ["Quran"]
    assert visible_tutor_subjects("Quran, Maths", catalog, "ar") == ["القرآن الكريم"]
    assert tutor_hidden_from_discovery("Maths", catalog)
    assert not tutor_hidden_from_discovery("Quran", catalog)
    assert catalog_match(catalog["quran"], "quran")
    assert language_match(["Arabic", "English"], "arabic")
    assert not language_match(["English"], "Arabic")
