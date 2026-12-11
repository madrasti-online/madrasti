import { createFileRoute } from "@tanstack/react-router";
import { RefundsPage } from "./refunds";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/refunds")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/refunds";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.refunds",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: RefundsPage,
});
