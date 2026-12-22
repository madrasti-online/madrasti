import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { Wizard, type Step } from "@/components/wizard/Wizard";
import { SocialLoginButtons } from "@/components/auth/SocialLoginButtons";
import { applyTeachingCatalog, tutorSignupSteps } from "@/data/registration";
import { fetchTeachingOptionLabels } from "@/lib/api";
import { useLang } from "@/lib/i18n";
import { useLocalePath } from "@/lib/locale-link";

export const Route = createFileRoute("/register/tutor")({
  beforeLoad: async () => redirectLegacyPublic("/register/tutor"),
});

function TutorRegisterPage() {
  const { lang } = useLang();
  const lp = useLocalePath();
  const [steps, setSteps] = useState<Step[]>(tutorSignupSteps);

  useEffect(() => {
    void fetchTeachingOptionLabels(lang === "ar" ? "ar" : "en")
      .then((labels) => setSteps(applyTeachingCatalog(tutorSignupSteps, labels)))
      .catch(() => {
        /* keep hardcoded defaults */
      });
  }, [lang]);

  return (
    <>
      <div className="mx-auto max-w-3xl px-6 pt-6">
        <a href={lp("/register")} className="text-sm font-semibold text-primary">
          Back
        </a>
        <SocialLoginButtons divider="or with your tutor details" />
      </div>
      <Wizard
        title="Tutor registration"
        steps={steps}
        role="tutor"
        statuses={["Draft", "Upload documents", "Submit for approval"]}
      />
    </>
  );
}

export { TutorRegisterPage as RegisterTutorPage };
