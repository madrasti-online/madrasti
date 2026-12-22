import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { RegisterChooserPage } from "@/components/auth/RegisterChooserPage";

export const Route = createFileRoute("/register/")({
  beforeLoad: async () => redirectLegacyPublic("/register"),
  component: RegisterChooserPage,
});
