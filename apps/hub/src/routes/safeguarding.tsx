import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/safeguarding")({
  head: () => ({
    meta: [
      { title: "Safeguarding Policy — Madrasti" },
      { name: "description", content: "How Madrasti.online protects children's safety and wellbeing." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="safeguarding" />,
});
