import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function ComplaintsPage() {
  return <LegalDocumentPage docId="complaints" />;
}

export const Route = createFileRoute("/complaints")({
  beforeLoad: async () => redirectLegacyPublic("/complaints"),
});
