import { createFileRoute } from "@tanstack/react-router";
import { LegalPoliciesPage } from "./legal-policies";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/legal-policies")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/legal-policies";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.hub_title",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: LegalPoliciesPage,
});
