import { redirect } from "@tanstack/react-router";
import { detectPublicLocaleServer } from "@/lib/detect-public-locale.server";
import { withPublicLocale, type PublicLocale } from "@/lib/public-locales";

/** 301 legacy unprefixed public URLs → /{locale}/... */
export async function redirectLegacyPublic(path: string): Promise<never> {
  let locale: PublicLocale = "en";
  try {
    locale = await detectPublicLocaleServer();
  } catch {
    locale = "en";
  }
  throw redirect({
    href: withPublicLocale(locale, path),
    statusCode: 301,
  });
}
