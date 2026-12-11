import { createFileRoute } from "@tanstack/react-router";
import { SelfStudyAssessmentPage } from "./self-study.assessment";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";

export const Route = createFileRoute("/$locale/self-study/assessment")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = "/self-study/assessment";
    return publicHead({
      locale: locale as PublicLocale,
      path,
      titleKey: "home.assessment_cta",
      descriptionKey: "home.self_study_blurb", noindex: true,
    });
  },
  component: SelfStudyAssessmentPage,
});
