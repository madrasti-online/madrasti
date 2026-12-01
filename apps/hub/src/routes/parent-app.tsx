import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/parent-app")({
  head: () => ({
    meta: [
      { title: "Madrasti Parent App" },
      { name: "description", content: "Follow attendance, Quran progress, fees and school messages for your children." },
      { property: "og:title", content: "Madrasti Parent App" },
      { property: "og:description", content: "Your child's school life in one free app." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "theme-color", content: "#147a8a" },
    ],
  }),
  component: Shell,
});

function Shell() {
  return (
    <div className="min-h-screen bg-deep md:grid md:place-items-center md:py-8">
      <div className="relative mx-auto flex h-[100dvh] w-full max-w-[430px] flex-col overflow-hidden bg-background md:h-[880px] md:rounded-[2.75rem] md:border-[10px] md:border-foreground md:shadow-2xl">
        <Outlet />
      </div>
    </div>
  );
}
