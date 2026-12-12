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

const DEFAULT_OG_IMAGE = `${SITE}/madrasti-logo.png`;

export function jsonLdScript(data: Record<string, unknown> | Record<string, unknown>[]) {
  return {
    type: "application/ld+json" as const,
    children: JSON.stringify(data),
  };
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Madrasti",
    url: SITE,
    logo: `${SITE}/favicon-v5.png`,
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Madrasti",
    url: SITE,
    inLanguage: PUBLIC_LOCALES.map((l) => l),
  };
}

export function publicHead(opts: {
  locale: PublicLocale;
  path?: string;
  titleKey: string;
  descriptionKey: string;
  noindex?: boolean;
  ogImage?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}) {
  const path = opts.path ?? "/";
  const title = translatePublic(opts.locale, opts.titleKey);
  const description = translatePublic(opts.locale, opts.descriptionKey);
  const canonical = absolutePublicUrl(opts.locale, path);
  const ogImage = opts.ogImage || DEFAULT_OG_IMAGE;
  const meta: Record<string, string>[] = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
    { property: "og:locale", content: opts.locale },
    { property: "og:image", content: ogImage },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: ogImage },
  ];
  if (opts.noindex) meta.push({ name: "robots", content: "noindex,nofollow" });
  const scripts = opts.jsonLd
    ? [jsonLdScript(opts.jsonLd)]
    : path === "/"
      ? [jsonLdScript([organizationJsonLd(), websiteJsonLd()])]
      : [];
  return {
    meta,
    links: [{ rel: "canonical", href: canonical }, ...hreflangLinks(path)],
    scripts,
  };
}
