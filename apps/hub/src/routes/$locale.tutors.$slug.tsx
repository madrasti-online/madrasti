import { createFileRoute } from "@tanstack/react-router";
import { TutorsSlugPage } from "./tutors.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/tutors/$slug")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/tutors/${params.slug}`;
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "discovery.tutors_title",
      descriptionKey: "discovery.tutors_blurb",
    });
  },
  component: TutorsSlugPage,
});
