import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { AssessmentFlow } from "@/components/self-study/AssessmentFlow";

export function SelfStudyAssessmentPage() {
  return <AssessmentFlow />;
}

export const Route = createFileRoute("/self-study/assessment")({
  beforeLoad: async () => redirectLegacyPublic("/self-study/assessment"),
});
