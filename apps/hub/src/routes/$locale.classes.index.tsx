import { createFileRoute } from "@tanstack/react-router";
import { ClassesIndexPage } from "./classes.index";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/classes/")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/classes";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.classes_title",
      descriptionKey: "discovery.classes_blurb",
    });
  },
  component: ClassesIndexPage,
});
