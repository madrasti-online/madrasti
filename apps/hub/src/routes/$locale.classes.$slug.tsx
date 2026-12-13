import { createFileRoute } from "@tanstack/react-router";
import { loadClassSlug, ClassesSlugPage } from "./classes.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { PageShell } from "@/components/site/SiteHeader";
import { NotFoundBlock } from "@/components/site/bits";

export const Route = createFileRoute("/$locale/classes/$slug")({
  loader: async ({ params }) => loadClassSlug(params.slug),
  head: ({ params, loaderData }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/classes/${params.slug}`;
    const title = loaderData?.item?.title || "Class";
    const description = loaderData?.item?.description || "Class on Madrasti";
    return {
      ...publicHead({
        locale: locale as PublicLocale,
        path,
        titleKey: "discovery.classes_title",
        descriptionKey: "discovery.classes_blurb",
      }),
      meta: [
        { title: `${title} — Madrasti` },
        { name: "description", content: description },
        { property: "og:title", content: `${title} — Madrasti` },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: function LocaleClassSlugPage() {
    const data = Route.useLoaderData();
    return <ClassesSlugPage data={data} />;
  },
  notFoundComponent: () => (
    <PageShell>
      <NotFoundBlock what="Class" />
    </PageShell>
  ),
  errorComponent: () => (
    <PageShell>
      <NotFoundBlock what="Class" />
    </PageShell>
  ),
});
