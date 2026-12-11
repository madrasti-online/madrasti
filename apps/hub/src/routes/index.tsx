import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

/** Legacy unprefixed home → /{locale} */
export const Route = createFileRoute("/")({
  beforeLoad: async () => redirectLegacyPublic("/"),
});
