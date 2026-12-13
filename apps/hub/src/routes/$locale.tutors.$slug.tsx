import { createFileRoute } from "@tanstack/react-router";
import { loadTutorSlug, TutorsSlugPage } from "./tutors.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { PageShell } from "@/components/site/SiteHeader";
import { NotFoundBlock } from "@/components/site/bits";

export const Route = createFileRoute("/$locale/tutors/$slug")({
  loader: async ({ params }) => loadTutorSlug(params.slug),
  head: ({ params, loaderData }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/tutors/${params.slug}`;
    const name = loaderData?.api?.display_name || loaderData?.catalog?.name || "Tutor";
    const bio = loaderData?.api?.bio || loaderData?.catalog?.bio || "";
    return {
      ...publicHead({
        locale: locale as PublicLocale,
        path,
        titleKey: "discovery.tutors_title",
        descriptionKey: "discovery.tutors_blurb",
      }),
      meta: [
        { title: `${name} — Madrasti tutor` },
        { name: "description", content: bio },
        { property: "og:title", content: `${name} — Madrasti tutor` },
        { property: "og:description", content: bio },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: function LocaleTutorSlugPage() {
    const data = Route.useLoaderData();
    return <TutorsSlugPage data={data} />;
  },
  notFoundComponent: () => (
    <PageShell>
      <NotFoundBlock what="Tutor" />
    </PageShell>
  ),
  errorComponent: () => (
    <PageShell>
      <NotFoundBlock what="Tutor" />
    </PageShell>
  ),
});
