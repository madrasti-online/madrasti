from app.i18n.catalogs import completeness, load_file_catalog, master_keys, merge_override, validate_upload
from app.i18n.public_locales import PUBLIC_LOCALES, detect_public_locale, match_public_locale_tag, with_public_locale
from app.modules.seo import _sitemap_index_xml_for_locales
from app.services.seo_locales import default_locales_config, parse_locales_json


def test_all_locales_complete():
    keys = master_keys()
    assert len(keys) >= 200
    for locale in PUBLIC_LOCALES:
        report = completeness(locale)
        assert report["percent"] == 100.0, locale
        catalog = load_file_catalog(locale)
        assert set(catalog["strings"].keys()) == set(keys)


def test_en_text_matches_reference():
    catalog = load_file_catalog("en")
    for key, entry in catalog["strings"].items():
        assert entry["text"] == entry["en"], key


def test_rtl_locales():
    for locale in ("ar", "ur", "fa"):
        assert load_file_catalog(locale)["dir"] == "rtl"


def test_accept_language_aliases():
    assert match_public_locale_tag("nb-NO") == "nb"
    assert match_public_locale_tag("no") == "nb"
    assert match_public_locale_tag("fr-BE") == "fr"
    assert match_public_locale_tag("pt-BR") == "pt"
    assert detect_public_locale("sv-SE,sv;q=0.9,en;q=0.8") == "sv"
    assert detect_public_locale("zh-CN") == "en"


def test_with_public_locale_query():
    assert with_public_locale("fr", "/auth?mode=register") == "/fr/auth?mode=register"
    assert with_public_locale("ar", "/") == "/ar"


def test_validate_upload_rejects_unknown_and_empty():
    keys = master_keys()
    try:
        validate_upload({"strings": {"not.a.key": "x"}}, keys)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "unknown" in str(exc).lower()
    sample_key = keys[0]
    try:
        validate_upload({"strings": {sample_key: "  "}}, keys)
        assert False, "expected ValueError"
    except ValueError as exc:
        assert "empty" in str(exc).lower()


def test_merge_override():
    base = load_file_catalog("en")
    key = master_keys()[0]
    merged = merge_override(base, {"strings": {key: {"text": "OVERRIDE"}}})
    assert merged["strings"][key]["text"] == "OVERRIDE"


def test_sitemap_index_lists_all_locales():
    xml = _sitemap_index_xml_for_locales(list(PUBLIC_LOCALES))
    assert "sitemapindex" in xml
    for locale in PUBLIC_LOCALES:
        assert f"/sitemaps/{locale}.xml" in xml


def test_seo_locales_default_keeps_all_twenty_four():
    cfg = default_locales_config()
    assert len(cfg["enabled"]) == 24
    assert cfg["default"] == "en"
    assert cfg["x_default"] == "en"
    narrowed = parse_locales_json('{"enabled":["en","ar","de"],"default":"en","x_default":"en"}')
    assert narrowed["enabled"] == ["en", "ar", "de"]
