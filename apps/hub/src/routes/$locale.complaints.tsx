import { createFileRoute } from "@tanstack/react-router";
import { ComplaintsPage } from "./complaints";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/complaints")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/complaints";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.complaints",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: ComplaintsPage,
});
