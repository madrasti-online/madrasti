import { createFileRoute } from "@tanstack/react-router";
import { SchoolsSlugPage } from "./schools.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/schools/$slug")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/schools/${params.slug}`;
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.schools_title",
      descriptionKey: "discovery.schools_blurb",
    });
  },
  component: SchoolsSlugPage,
});
