import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Madrasti" },
      { name: "description", content: "How Madrasti collects and uses personal data." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="privacy" />,
});
