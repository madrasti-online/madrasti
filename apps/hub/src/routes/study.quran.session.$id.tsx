import { createFileRoute, redirect } from "@tanstack/react-router";

/** Session UI lives inside the dashboard shell so the left menu stays visible. */
export const Route = createFileRoute("/study/quran/session/$id")({
  beforeLoad: ({ params }) => {
    const sid = Number(params.id);
    throw redirect({
      to: "/dashboard/$page",
      params: { page: "quran" },
      search: Number.isFinite(sid) && sid > 0 ? { sid } : {},
    });
  },
  component: () => null,
});
