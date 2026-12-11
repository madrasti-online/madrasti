import { createFileRoute } from "@tanstack/react-router";
import { ReportPage } from "./report";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/report")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/report";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "report.title",
      descriptionKey: "report.blurb",
    });
  },
  component: ReportPage,
});
