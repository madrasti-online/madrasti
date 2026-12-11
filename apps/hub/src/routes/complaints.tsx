import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/complaints")({
  head: () => ({
    meta: [
      { title: "Complaints Policy — Madrasti" },
      { name: "description", content: "How to raise a complaint about Madrasti.online services." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="complaints" />,
});
