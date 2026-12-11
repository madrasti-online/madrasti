import { createFileRoute } from "@tanstack/react-router";
import { ClassesSlugPage } from "./classes.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/classes/$slug")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/classes/${params.slug}`;
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.classes_title",
      descriptionKey: "discovery.classes_blurb",
    });
  },
  component: ClassesSlugPage,
});
