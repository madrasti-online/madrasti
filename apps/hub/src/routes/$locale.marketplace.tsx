import { createFileRoute } from "@tanstack/react-router";
import { MarketplacePage } from "./marketplace";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/marketplace")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/marketplace";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.marketplace_title",
      descriptionKey: "discovery.marketplace_blurb",
    });
  },
  component: MarketplacePage,
});
