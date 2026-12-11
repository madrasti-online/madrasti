import {
  DEFAULT_PUBLIC_LOCALE,
  PUBLIC_LOCALES,
  type PublicLocale,
  withPublicLocale,
} from "@/lib/public-locales";
import { translatePublic } from "@/lib/public-i18n";

const SITE = (import.meta.env["VITE_PUBLIC_SITE_URL"] as string | undefined)?.replace(/\/$/, "") || "https://madrasti.online";

export function siteOrigin(): string {
  return SITE;
}

export function absolutePublicUrl(locale: PublicLocale, path = "/"): string {
  return `${SITE}${withPublicLocale(locale, path)}`;
}

export function hreflangLinks(path = "/"): { rel: "alternate"; hrefLang: string; href: string }[] {
  const links: { rel: "alternate"; hrefLang: string; href: string }[] = PUBLIC_LOCALES.map((locale) => ({
    rel: "alternate" as const,
    hrefLang: locale,
    href: absolutePublicUrl(locale, path),
  }));
  links.push({
    rel: "alternate",
    hrefLang: "x-default",
    href: absolutePublicUrl(DEFAULT_PUBLIC_LOCALE, path),
  });
  return links;
}

export function publicHead(opts: {
  locale: PublicLocale;
  path?: string;
  titleKey: string;
  descriptionKey: string;
  noindex?: boolean;
}) {
  const path = opts.path ?? "/";
  const title = translatePublic(opts.locale, opts.titleKey);
  const description = translatePublic(opts.locale, opts.descriptionKey);
  const canonical = absolutePublicUrl(opts.locale, path);
  const meta: Record<string, string>[] = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: opts.locale },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (opts.noindex) meta.push({ name: "robots", content: "noindex,nofollow" });
  return {
    meta,
    links: [{ rel: "canonical", href: canonical }, ...hreflangLinks(path)],
  };
}
