import { createFileRoute } from "@tanstack/react-router";
import { CookiesPage } from "./cookies";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/cookies")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/cookies";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.cookies",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: CookiesPage,
});
