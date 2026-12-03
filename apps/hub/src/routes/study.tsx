import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getDashboardUser } from "@/lib/dashboard-session";

export const Route = createFileRoute("/study")({
  ssr: false,
  beforeLoad: async () => {
    const user = await getDashboardUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  component: () => <Outlet />,
});
