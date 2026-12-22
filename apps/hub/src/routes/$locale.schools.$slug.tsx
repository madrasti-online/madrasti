import { createFileRoute } from "@tanstack/react-router";
import { loadSchoolSlug, SchoolsSlugPage } from "./schools.$slug";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { PageShell } from "@/components/site/SiteHeader";
import { NotFoundBlock } from "@/components/site/bits";

export const Route = createFileRoute("/$locale/schools/$slug")({
  loader: async ({ params }) => loadSchoolSlug(params.slug),
  head: ({ params, loaderData }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const path = `/schools/${params.slug}`;
    const title =
      loaderData?.source === "catalog"
        ? loaderData.school.name
        : loaderData?.api?.name || "School";
    const description =
      loaderData?.source === "catalog"
        ? loaderData.school.about
        : (locale === "ar" && loaderData?.api?.description_ar) ||
          loaderData?.api?.description ||
          "School listing on Madrasti";
    return {
      ...publicHead({
        locale: locale as PublicLocale,
        path,
        titleKey: "discovery.schools_title",
        descriptionKey: "discovery.schools_blurb",
      }),
      meta: [
        { title: `${title} — Madrasti` },
        { name: "description", content: description },
        { property: "og:title", content: `${title} — Madrasti` },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: function LocaleSchoolSlugPage() {
    const data = Route.useLoaderData();
    return <SchoolsSlugPage data={data} />;
  },
  notFoundComponent: () => (
    <PageShell>
      <NotFoundBlock what="School" />
    </PageShell>
  ),
  errorComponent: () => (
    <PageShell>
      <NotFoundBlock what="School" />
    </PageShell>
  ),
});
