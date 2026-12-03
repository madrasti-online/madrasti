import { createFileRoute } from "@tanstack/react-router";
import { StudioDashboard } from "@/components/study/StudioPages";

export const Route = createFileRoute("/study/creation/")({
  component: StudioDashboard,
});
