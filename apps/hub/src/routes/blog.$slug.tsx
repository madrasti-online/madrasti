import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

export const Route = createFileRoute("/blog/$slug")({
  beforeLoad: async ({ params }) => redirectLegacyPublic(`/blog/${params.slug}`),
});
