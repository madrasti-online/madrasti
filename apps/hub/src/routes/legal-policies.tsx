import { createFileRoute } from "@tanstack/react-router";
import { LegalHubPage } from "@/components/site/LegalDocumentPage";

export const Route = createFileRoute("/legal-policies")({
  head: () => ({
    meta: [
      { title: "Legal & Trust — Madrasti" },
      {
        name: "description",
        content: "Read Madrasti.online policies, safeguarding information and how to contact our team.",
      },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: LegalHubPage,
});
