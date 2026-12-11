import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalHubPage } from "@/components/site/LegalDocumentPage";

export { LegalHubPage as LegalPoliciesPage };

export const Route = createFileRoute("/legal-policies")({
  beforeLoad: async () => redirectLegacyPublic("/legal-policies"),
});
