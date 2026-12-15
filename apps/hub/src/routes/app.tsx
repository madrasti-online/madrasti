import { createFileRoute } from "@tanstack/react-router";
import { FreeAppDemoPlayer } from "@/components/site/FreeAppDemoPlayer";

export const Route = createFileRoute("/app")({
  head: () => ({
    meta: [
      { title: "Free app demo — Madrasti" },
      {
        name: "description",
        content: "Try free Arabic lessons and Quran without an account. Content set by the school in Free app demo.",
      },
      { property: "og:title", content: "Free app demo — Madrasti" },
      {
        property: "og:description",
        content: "Open free Arabic lessons and Quran parts with no login.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "theme-color", content: "#147a8a" },
    ],
  }),
  component: AppDemoPage,
});

function AppDemoPage() {
  return (
    <div className="min-h-screen bg-deep md:grid md:place-items-center md:py-8">
      <div className="relative mx-auto flex h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-background md:h-[880px] md:rounded-[2.75rem] md:border-[10px] md:border-foreground md:shadow-2xl">
        <FreeAppDemoPlayer />
      </div>
    </div>
  );
}
