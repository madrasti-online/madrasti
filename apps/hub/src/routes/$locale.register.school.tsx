import { createFileRoute } from "@tanstack/react-router";
import { RegisterSchoolPage } from "./register.school";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/register/school")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/register/school";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "register.school_title",
      descriptionKey: "home.meta_description", noindex: true,
    });
  },
  component: RegisterSchoolPage,
});
