import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "./terms";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/terms")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/terms";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.terms",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: TermsPage,
});
