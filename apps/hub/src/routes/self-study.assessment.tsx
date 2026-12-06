import { createFileRoute } from "@tanstack/react-router";
import { AssessmentFlow } from "@/components/self-study/AssessmentFlow";

export const Route = createFileRoute("/self-study/assessment")({
  component: () => <AssessmentFlow />,
});
