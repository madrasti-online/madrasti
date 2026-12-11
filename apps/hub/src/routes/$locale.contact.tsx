import { createFileRoute } from "@tanstack/react-router";
import { ContactPage } from "./contact";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/contact")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/contact";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "contact.title",
      descriptionKey: "contact.blurb",
    });
  },
  component: ContactPage,
});
