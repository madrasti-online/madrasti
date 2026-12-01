import ar from "../locales/ar.json";
import en from "../locales/en.json";

export type Locale = "en" | "ar";

const catalogs: Record<Locale, Record<string, string>> = {
  en,
  ar,
};

/** Default locale is English; missing keys fall back to English. */
export function t(key: string, locale: Locale = "en"): string {
  return catalogs[locale]?.[key] ?? catalogs.en[key] ?? key;
}

export function isRtl(locale: Locale): boolean {
  return locale === "ar";
}

export { en, ar };
