import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/verification")({
  head: () => ({
    meta: [
      { title: "Tutor Verification — Madrasti" },
      { name: "description", content: "How Madrasti verifies tutors and what badges mean." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="verification" />,
});
