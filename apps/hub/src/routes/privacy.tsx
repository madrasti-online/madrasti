import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function PrivacyPage() {
  return <LegalDocumentPage docId="privacy" />;
}

export const Route = createFileRoute("/privacy")({
  beforeLoad: async () => redirectLegacyPublic("/privacy"),
});
