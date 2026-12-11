import { createFileRoute } from "@tanstack/react-router";
import { RegisterTutorPage } from "./register.tutor";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/register/tutor")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/register/tutor";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "register.tutor_title",
      descriptionKey: "home.meta_description", noindex: true,
    });
  },
  component: RegisterTutorPage,
});
