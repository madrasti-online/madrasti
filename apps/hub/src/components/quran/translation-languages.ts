import type { Lang } from "@/lib/i18n";
import type { TranslationEdition } from "./quran-translation-api";

// Some catalogs use English language names, others use BCP 47 tags. This is a
// lookup aid, never an allowlist: unrecognised languages keep their source label.
const isoCodes =
  "aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu ckb fil mni yue";
const tagsByName = new Map<string, string>([
  ["azeri", "az"],
  ["bangla", "bn"],
  ["central khmer", "km"],
  ["dari", "fa-AF"],
  ["divehi", "dv"],
  ["divehi, dhivehi, maldivian", "dv"],
  ["farsi", "fa"],
  ["ganda", "lg"],
  ["luganda", "lg"],
  ["mandarin chinese", "zh"],
  ["maranao", "mrw"],
  ["oromo language", "om"],
  ["pushto", "ps"],
  ["sinhala, sinhalese", "si"],
  ["uighur, uyghur", "ug"],
]);
let indexedEnglishNames = false;
const displayNames = new Map<string, Intl.DisplayNames>();

function nameIn(locale: string, tag: string) {
  try {
    let names = displayNames.get(locale);
    if (!names) {
      names = new Intl.DisplayNames(locale, { type: "language", fallback: "none" });
      displayNames.set(locale, names);
    }
    return names.of(tag);
  } catch {
    return undefined;
  }
}

export function languageTag(raw: string): string | undefined {
  if (/^[a-z]{2,3}([_-][a-z0-9]{2,8})*$/i.test(raw)) {
    try {
      return Intl.getCanonicalLocales(raw.replaceAll("_", "-"))[0];
    } catch {
      // Fall back to the catalog's language name below.
    }
  }
  if (!indexedEnglishNames) {
    for (const tag of isoCodes.split(" ")) {
      const name = nameIn("en", tag);
      if (name) tagsByName.set(name.toLowerCase(), tag);
    }
    indexedEnglishNames = true;
  }
  return tagsByName.get(raw.toLowerCase());
}

export function searchText(value: string) {
  return value.trim().normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Use the edition's language, not the dashboard locale or an opening quotation. */
export function translationDirection(tag?: string, editionName = ""): "rtl" | "ltr" | "auto" {
  if (!tag) return "auto";
  try {
    const locale = new Intl.Locale(tag);
    if (!locale.script && /\b(roman|latin)\b/i.test(editionName)) return "ltr";
    // Both Arabic- and Latin-script editions exist for these languages.
    if (!locale.script && ["ku", "az", "ha", "pa"].includes(locale.language)) return "auto";
    const script = locale.script || locale.maximize().script;
    if (!script) return "auto";
    return /^(Arab|Hebr|Thaa|Adlm|Nkoo|Syrc|Rohg|Samr|Mand|Mend)$/.test(script) ? "rtl" : "ltr";
  } catch {
    return "auto";
  }
}

type LanguageGroup = {
  tag: string | undefined;
  label: string;
  native: string | undefined;
  search: string;
  editions: TranslationEdition[];
};

export function groupTranslations(editions: TranslationEdition[], locale: Lang) {
  const groups = new Map<string, LanguageGroup>();
  for (const edition of editions) {
    const tag = languageTag(edition.language);
    const key = tag ?? edition.language.toLowerCase();
    let group = groups.get(key);
    if (!group) {
      const label = (tag && nameIn(locale, tag)) || edition.language;
      const native = tag && nameIn(tag, tag);
      group = {
        tag,
        label,
        native: native && native !== label ? native : undefined,
        search: searchText(
          [label, native, tag, edition.language, tag && nameIn("en", tag)].join(" "),
        ),
        editions: [],
      };
      groups.set(key, group);
    } else if (!group.search.includes(searchText(edition.language))) {
      group.search += " " + searchText(edition.language);
    }
    group.editions.push(edition);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, locale));
}
