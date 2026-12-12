import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

export const Route = createFileRoute("/blog")({
  beforeLoad: async () => redirectLegacyPublic("/blog"),
});
