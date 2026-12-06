import { createFileRoute, redirect } from "@tanstack/react-router";

/** Alias entry: /quran → dashboard Quran (keeps main side menu). */
export const Route = createFileRoute("/quran")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard/$page", params: { page: "quran" }, search: {} });
  },
});
