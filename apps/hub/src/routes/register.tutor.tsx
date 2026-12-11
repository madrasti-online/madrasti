import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { Wizard, type Step } from "@/components/wizard/Wizard";
import { applyTeachingCatalog, tutorSignupSteps } from "@/data/registration";
import { fetchTeachingOptionLabels } from "@/lib/api";
import { useLang } from "@/lib/i18n";

export const Route = createFileRoute("/register/tutor")({
  beforeLoad: async () => redirectLegacyPublic("/register/tutor"),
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

export { TutorRegisterPage as RegisterTutorPage };
