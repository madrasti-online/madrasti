import { createFileRoute } from "@tanstack/react-router";
import { SelfStudyStudentHome } from "@/components/self-study/SelfStudyStudentHome";

export const Route = createFileRoute("/study/")({
  component: StudyHome,
});

function StudyHome() {
  return <SelfStudyStudentHome />;
}
