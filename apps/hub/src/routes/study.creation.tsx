import { createFileRoute, Outlet } from "@tanstack/react-router";
import { StudioShell } from "@/components/study/StudioShell";

export const Route = createFileRoute("/study/creation")({
  component: () => (
    <StudioShell>
      <Outlet />
    </StudioShell>
  ),
});
