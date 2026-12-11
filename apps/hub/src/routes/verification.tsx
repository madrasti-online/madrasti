import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function VerificationPage() {
  return <LegalDocumentPage docId="verification" />;
}

export const Route = createFileRoute("/verification")({
  beforeLoad: async () => redirectLegacyPublic("/verification"),
});
