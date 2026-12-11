import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function SafeguardingPage() {
  return <LegalDocumentPage docId="safeguarding" />;
}

export const Route = createFileRoute("/safeguarding")({
  beforeLoad: async () => redirectLegacyPublic("/safeguarding"),
});
