import { createFileRoute } from "@tanstack/react-router";
import { LegalDocumentPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/refunds")({
  head: () => ({
    meta: [
      { title: "Cancellations & Refunds — Madrasti" },
      { name: "description", content: "Cancellation and refund policy for Madrasti.online." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: () => <LegalDocumentPage docId="refunds" />,
});
