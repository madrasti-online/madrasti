import { usePublicI18n } from "@/lib/public-i18n";
import { withPublicLocale } from "@/lib/public-locales";

/** Build a public path under the active locale (falls back to /en). */
export function useLocalePath() {
  const { locale } = usePublicI18n();
  return (path: string) => withPublicLocale(locale || "en", path);
}
