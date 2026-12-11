import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function TermsPage() {
  return <LegalDocumentPage docId="terms" />;
}

export const Route = createFileRoute("/terms")({
  beforeLoad: async () => redirectLegacyPublic("/terms"),
});
