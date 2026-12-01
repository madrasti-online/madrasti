import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Wizard, type Step } from "@/components/wizard/Wizard";
import { applyTeachingCatalog, tutorSignupSteps } from "@/data/registration";
import { fetchTeachingOptionLabels } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export const Route = createFileRoute("/register/tutor")({
  head: () => ({
    meta: [
      { title: "Become a tutor — Madrasti" },
      { name: "description", content: "Register as a verified Madrasti tutor with a short, flexible signup." },
      { property: "og:title", content: "Become a tutor — Madrasti" },
      { property: "og:description", content: "Register as a verified Madrasti tutor with a short, flexible signup." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TutorRegisterPage,
});

function TutorRegisterPage() {
  const { lang } = useLang();
  const [steps, setSteps] = useState<Step[]>(tutorSignupSteps);

  useEffect(() => {
    void fetchTeachingOptionLabels(lang === "ar" ? "ar" : "en")
      .then((labels) => setSteps(applyTeachingCatalog(tutorSignupSteps, labels)))
      .catch(() => {
        /* keep hardcoded defaults */
      });
  }, [lang]);

  return (
    <Wizard
      title="Tutor registration"
      steps={steps}
      role="tutor"
      statuses={["Draft", "Upload documents", "Submit for approval"]}
    />
  );
}
