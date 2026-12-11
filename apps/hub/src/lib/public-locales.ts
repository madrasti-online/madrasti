/** Public website locales only (24). Portals stay EN/AR via `Lang` in i18n.tsx. */

export const PUBLIC_LOCALES = [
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
] as const;

export type PublicLocale = (typeof PUBLIC_LOCALES)[number];

export const PUBLIC_LOCALE_SET = new Set<string>(PUBLIC_LOCALES);

export const PUBLIC_LOCALE_META: Record<
  PublicLocale,
  { nativeName: string; dir: "rtl" | "ltr"; englishName: string; flag: string; flagCode: string }
> = {
  ar: { nativeName: "العربية", dir: "rtl", englishName: "Arabic", flag: "🇸🇦", flagCode: "sa" },
  en: { nativeName: "English", dir: "ltr", englishName: "English", flag: "🇬🇧", flagCode: "gb" },
  fr: { nativeName: "Français", dir: "ltr", englishName: "French", flag: "🇫🇷", flagCode: "fr" },
  de: { nativeName: "Deutsch", dir: "ltr", englishName: "German", flag: "🇩🇪", flagCode: "de" },
  nl: { nativeName: "Nederlands", dir: "ltr", englishName: "Dutch", flag: "🇳🇱", flagCode: "nl" },
  sv: { nativeName: "Svenska", dir: "ltr", englishName: "Swedish", flag: "🇸🇪", flagCode: "se" },
  nb: { nativeName: "Norsk", dir: "ltr", englishName: "Norwegian Bokmål", flag: "🇳🇴", flagCode: "no" },
  da: { nativeName: "Dansk", dir: "ltr", englishName: "Danish", flag: "🇩🇰", flagCode: "dk" },
  fi: { nativeName: "Suomi", dir: "ltr", englishName: "Finnish", flag: "🇫🇮", flagCode: "fi" },
  es: { nativeName: "Español", dir: "ltr", englishName: "Spanish", flag: "🇪🇸", flagCode: "es" },
  it: { nativeName: "Italiano", dir: "ltr", englishName: "Italian", flag: "🇮🇹", flagCode: "it" },
  pt: { nativeName: "Português", dir: "ltr", englishName: "Portuguese", flag: "🇵🇹", flagCode: "pt" },
  pl: { nativeName: "Polski", dir: "ltr", englishName: "Polish", flag: "🇵🇱", flagCode: "pl" },
  ru: { nativeName: "Русский", dir: "ltr", englishName: "Russian", flag: "🇷🇺", flagCode: "ru" },
  uk: { nativeName: "Українська", dir: "ltr", englishName: "Ukrainian", flag: "🇺🇦", flagCode: "ua" },
  bs: { nativeName: "Bosanski", dir: "ltr", englishName: "Bosnian", flag: "🇧🇦", flagCode: "ba" },
  sq: { nativeName: "Shqip", dir: "ltr", englishName: "Albanian", flag: "🇦🇱", flagCode: "al" },
  tr: { nativeName: "Türkçe", dir: "ltr", englishName: "Turkish", flag: "🇹🇷", flagCode: "tr" },
  ur: { nativeName: "اردو", dir: "rtl", englishName: "Urdu", flag: "🇵🇰", flagCode: "pk" },
  fa: { nativeName: "فارسی", dir: "rtl", englishName: "Persian", flag: "🇮🇷", flagCode: "ir" },
  bn: { nativeName: "বাংলা", dir: "ltr", englishName: "Bengali", flag: "🇧🇩", flagCode: "bd" },
  so: { nativeName: "Soomaali", dir: "ltr", englishName: "Somali", flag: "🇸🇴", flagCode: "so" },
  id: { nativeName: "Bahasa Indonesia", dir: "ltr", englishName: "Indonesian", flag: "🇮🇩", flagCode: "id" },
  ms: { nativeName: "Bahasa Melayu", dir: "ltr", englishName: "Malay", flag: "🇲🇾", flagCode: "my" },
};

export const RTL_PUBLIC_LOCALES: ReadonlySet<PublicLocale> = new Set(["ar", "ur", "fa"]);

export const DEFAULT_PUBLIC_LOCALE: PublicLocale = "en";
export const PUBLIC_LANG_STORAGE_KEY = "madrasti-public-lang";
export const PUBLIC_LANG_COOKIE = "madrasti_public_lang";

/** Map browser / Accept-Language tags to a supported public locale. */
const ALIAS_EXACT: Record<string, PublicLocale> = {
  ar: "ar",
  en: "en",
  fr: "fr",
  de: "de",
  nl: "nl",
  sv: "sv",
  nb: "nb",
  nn: "nb",
  no: "nb",
  da: "da",
  fi: "fi",
  es: "es",
  it: "it",
  pt: "pt",
  pl: "pl",
  ru: "ru",
  uk: "uk",
  bs: "bs",
  sq: "sq",
  tr: "tr",
  ur: "ur",
  fa: "fa",
  bn: "bn",
  so: "so",
  id: "id",
  ms: "ms",
  // Regional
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
};

export function isPublicLocale(value: string | null | undefined): value is PublicLocale {
  return !!value && PUBLIC_LOCALE_SET.has(value);
}

export function publicLocaleDir(locale: PublicLocale): "rtl" | "ltr" {
  return PUBLIC_LOCALE_META[locale].dir;
}

/** Resolve a single language tag (e.g. fr-BE, nb-NO) to a supported locale. */
export function matchPublicLocaleTag(tag: string): PublicLocale | null {
  const raw = tag.trim().toLowerCase().replace(/_/g, "-");
  if (!raw) return null;
  if (ALIAS_EXACT[raw]) return ALIAS_EXACT[raw];
  const primary = raw.split("-")[0] || "";
  if (primary.startsWith("zh")) return DEFAULT_PUBLIC_LOCALE;
  if (ALIAS_EXACT[primary]) return ALIAS_EXACT[primary];
  if (primary === "no") return "nb";
  return null;
}

/** Parse Accept-Language / navigator.languages into the best public locale. */
export function detectPublicLocale(headerOrList: string | readonly string[] | null | undefined): PublicLocale {
  const tags: string[] = [];
  if (typeof headerOrList === "string") {
    for (const part of headerOrList.split(",")) {
      const tag = part.split(";")[0]?.trim();
      if (tag) tags.push(tag);
    }
  } else if (Array.isArray(headerOrList)) {
    tags.push(...headerOrList);
  }
  for (const tag of tags) {
    const matched = matchPublicLocaleTag(tag);
    if (matched) return matched;
  }
  return DEFAULT_PUBLIC_LOCALE;
}

export function stripLocalePrefix(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length && isPublicLocale(parts[0])) {
    const rest = parts.slice(1).join("/");
    return rest ? `/${rest}` : "/";
  }
  return pathname.startsWith("/") ? pathname : `/${pathname}`;
}

export function withPublicLocale(locale: PublicLocale, path = "/"): string {
  const [rawPath, query = ""] = path.split("?");
  const clean = stripLocalePrefix(rawPath || "/");
  const base = clean === "/" ? `/${locale}` : `/${locale}${clean.startsWith("/") ? clean : `/${clean}`}`;
  return query ? `${base}?${query}` : base;
}

/** First path segments that must NOT be treated as public locale trees. */
export const NON_PUBLIC_ROOT_SEGMENTS = new Set([
  "dashboard",
  "study",
  "parent-app",
  "recorder",
  "h5p",
  "fees",
  "invite",
  "join",
  "tutor-invite",
  "quran",
  "api",
  "uploads",
  "downloads",
  "classroom",
  "auth", // callbacks stay unprefixed; localised entry is /$locale/auth
  "reset-password",
]);
