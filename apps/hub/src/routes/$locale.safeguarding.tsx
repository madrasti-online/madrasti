import { createFileRoute } from "@tanstack/react-router";
import { SafeguardingPage } from "./safeguarding";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/safeguarding")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/safeguarding";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.safeguarding",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: SafeguardingPage,
});
