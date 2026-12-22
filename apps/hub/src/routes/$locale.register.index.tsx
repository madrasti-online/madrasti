import { createFileRoute } from "@tanstack/react-router";
import { RegisterChooserPage } from "@/components/auth/RegisterChooserPage";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/register/")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    return publicHead({
      locale: locale as PublicLocale,
      path: "/register",
      titleKey: "register.choose_title",
      descriptionKey: "register.choose_lead",
      noindex: true,
    });
  },
  component: RegisterChooserPage,
});
