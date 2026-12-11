import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import {
  DEFAULT_PUBLIC_LOCALE,
  PUBLIC_LOCALE_META,
  type PublicLocale,
  isPublicLocale,
  publicLocaleDir,
} from "@/lib/public-locales";

export type CatalogEntry = { en: string; text: string };
export type PublicCatalog = {
  locale: string;
  dir: "rtl" | "ltr";
  updated_at?: string;
  strings: Record<string, CatalogEntry>;
};

const catalogModules = import.meta.glob("../locales/public/*.json", { eager: true }) as Record<
  string,
  { default: PublicCatalog } | PublicCatalog
>;

const CATALOGS: Partial<Record<PublicLocale, PublicCatalog>> = {};
for (const [path, mod] of Object.entries(catalogModules)) {
  const data = ("default" in mod ? mod.default : mod) as PublicCatalog;
  const locale = data?.locale;
  if (isPublicLocale(locale)) CATALOGS[locale] = data;
}

function lookupVariants(value: string): string[] {
  const out = [value];
  const trimmed = value.trim();
  if (trimmed && trimmed !== value) out.push(trimmed);
  const noPunct = trimmed.replace(/[.!?…]+$/u, "").trim();
  if (noPunct && noPunct !== trimmed) out.push(noPunct);
  const withDot = noPunct ? `${noPunct}.` : "";
  if (withDot && withDot !== trimmed) out.push(withDot);
  return out;
}

function buildLookups(catalog: PublicCatalog | undefined) {
  const byKey = new Map<string, string>();
  const byEnglish = new Map<string, string>();
  if (!catalog?.strings) return { byKey, byEnglish };
  for (const [key, entry] of Object.entries(catalog.strings)) {
    if (!entry?.text) continue;
    byKey.set(key, entry.text);
    for (const variant of lookupVariants(key)) byKey.set(variant, entry.text);
    if (entry.en) {
      for (const variant of lookupVariants(entry.en)) byEnglish.set(variant, entry.text);
    }
  }
  return { byKey, byEnglish };
}

type PublicI18nState = {
  locale: PublicLocale;
  dir: "rtl" | "ltr";
  /** Translate by stable key (`nav.home`) or English source string (`Home`). */
  t: (keyOrEnglish: string) => string;
  catalog: PublicCatalog | undefined;
};

const PublicI18nContext = createContext<PublicI18nState>({
  locale: DEFAULT_PUBLIC_LOCALE,
  dir: "ltr",
  t: (k) => k,
  catalog: undefined,
});

export function getPublicCatalog(locale: PublicLocale): PublicCatalog | undefined {
  return CATALOGS[locale] ?? CATALOGS.en;
}

export function translatePublic(locale: PublicLocale, keyOrEnglish: string): string {
  const catalog = getPublicCatalog(locale);
  const { byKey, byEnglish } = buildLookups(catalog);
  return byKey.get(keyOrEnglish) ?? byEnglish.get(keyOrEnglish) ?? keyOrEnglish;
}

export function PublicI18nProvider({
  locale,
  children,
}: {
  locale: PublicLocale;
  children: ReactNode;
}) {
  const catalog = getPublicCatalog(locale);
  const lookups = useMemo(() => buildLookups(catalog), [catalog]);
  const t = useCallback(
    (keyOrEnglish: string) =>
      lookups.byKey.get(keyOrEnglish) ?? lookups.byEnglish.get(keyOrEnglish) ?? keyOrEnglish,
    [lookups],
  );
  const value = useMemo<PublicI18nState>(
    () => ({
      locale,
      dir: publicLocaleDir(locale),
      t,
      catalog,
    }),
    [locale, t, catalog],
  );
  return <PublicI18nContext.Provider value={value}>{children}</PublicI18nContext.Provider>;
}

export function usePublicI18n() {
  return useContext(PublicI18nContext);
}

/** Prefer public catalog on public pages; falls back to English key. */
export function usePublicT() {
  const { t, locale, dir } = usePublicI18n();
  return { t, locale, dir, meta: PUBLIC_LOCALE_META[locale] };
}

export function publicMeta(
  locale: PublicLocale,
  titleKey: string,
  descriptionKey: string,
): { title: string; description: string } {
  return {
    title: translatePublic(locale, titleKey),
    description: translatePublic(locale, descriptionKey),
  };
}
