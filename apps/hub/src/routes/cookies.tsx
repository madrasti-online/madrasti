import { createFileRoute } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export function CookiesPage() {
  return <LegalDocumentPage docId="cookies" />;
}

export const Route = createFileRoute("/cookies")({
  beforeLoad: async () => redirectLegacyPublic("/cookies"),
});
