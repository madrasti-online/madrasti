import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import {
  DEFAULT_PUBLIC_LOCALE,
  PUBLIC_LANG_COOKIE,
  detectPublicLocale,
  isPublicLocale,
  type PublicLocale,
} from "@/lib/public-locales";

/** Server-only: cookie preference, else Accept-Language, else English. */
export const detectPublicLocaleServer = createServerFn({ method: "GET" }).handler((): PublicLocale => {
  const cookieRaw = getCookie(PUBLIC_LANG_COOKIE);
  if (isPublicLocale(cookieRaw)) return cookieRaw;
  return detectPublicLocale(getRequestHeader("accept-language") ?? null);
});

export function fallbackPublicLocale(): PublicLocale {
  return DEFAULT_PUBLIC_LOCALE;
}
