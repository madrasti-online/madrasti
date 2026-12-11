import { createFileRoute } from "@tanstack/react-router";
import { SchoolsIndexPage } from "./schools.index";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/schools/")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/schools";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.schools_title",
      descriptionKey: "discovery.schools_blurb",
    });
  },
  component: SchoolsIndexPage,
});
