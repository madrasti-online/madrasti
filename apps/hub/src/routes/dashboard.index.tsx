import { createFileRoute, redirect } from "@tanstack/react-router";
import { dashboards } from "@/data/dashboards";

export const Route = createFileRoute("/dashboard/")({
  beforeLoad: ({ context }) => {
    const first = dashboards[context.user.role][0];
    throw redirect({ to: "/dashboard/$page", params: { page: first?.id ?? "dashboard" }, search: {} });
  },
});
