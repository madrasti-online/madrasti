import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "./privacy";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/privacy")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/privacy";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.privacy",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: PrivacyPage,
});
