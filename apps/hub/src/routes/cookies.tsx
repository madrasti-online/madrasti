import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookie Policy — Madrasti" },
      { name: "description", content: "How Madrasti.online uses cookies and similar technologies." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="cookies" />,
});
