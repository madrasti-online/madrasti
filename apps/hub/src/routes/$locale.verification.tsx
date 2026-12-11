import { createFileRoute } from "@tanstack/react-router";
import { VerificationPage } from "./verification";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/verification")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/verification";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "legal.verification",
      descriptionKey: "legal.hub_blurb",
    });
  },
  component: VerificationPage,
});
