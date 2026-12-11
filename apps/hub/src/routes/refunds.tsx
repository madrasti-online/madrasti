import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function RefundsPage() {
  return <LegalDocumentPage docId="refunds" />;
}

export const Route = createFileRoute("/refunds")({
  beforeLoad: async () => redirectLegacyPublic("/refunds"),
});
