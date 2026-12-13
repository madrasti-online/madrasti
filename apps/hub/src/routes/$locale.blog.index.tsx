import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/site/SiteHeader";
import { LocaleLink } from "@/components/site/LocaleLink";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";
import { usePublicI18n } from "@/lib/public-i18n";
import { API_BASE, mediaUrl } from "@/lib/api";
import { ArrowRight, BookOpen, Calendar } from "lucide-react";

type BlogItem = {
  id: number;
  slug: string;
  title: string;
  excerpt?: string | null;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  published_at?: string | null;
  author_name?: string | null;
};

/** Display as day / month / year (e.g. 13 / 12 / 2026). */
function formatBlogDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day} / ${month} / ${year}`;
}

export const Route = createFileRoute("/$locale/blog/")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    return publicHead({
      locale: locale as PublicLocale,
      path: "/blog",
      titleKey: "blog.meta_title",
      descriptionKey: "blog.meta_description",
    });
  },
  component: BlogIndexPage,
});

function BlogIndexPage() {
  const { t } = useLang();
  const { locale } = usePublicI18n();
  const { data, isLoading } = useQuery({
    queryKey: ["blog-posts", locale],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/modules/blog/posts?locale=${encodeURIComponent(locale)}`);
      if (!res.ok) throw new Error(`Blog failed (${res.status})`);
      return (await res.json()) as { items: BlogItem[] };
    },
  });
  const items = data?.items || [];
  const title = t("blog.title") !== "blog.title" ? t("blog.title") : "Blog";
  const blurb =
    t("blog.blurb") !== "blog.blurb"
      ? t("blog.blurb")
      : "Stories, guides and updates for families, schools and tutors.";

  return (
    <PageShell>
      <section className="border-b bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/10 via-background to-background">
        <div className="mx-auto w-full max-w-6xl px-6 py-10 md:py-12">
          <div className="inline-flex items-center gap-2 rounded-full border bg-card/80 px-3 py-1 text-xs font-medium text-muted-foreground">
            <BookOpen className="h-3.5 w-3.5 text-primary" />
            Madrasti
          </div>
          <h1 className="mt-3 font-display text-3xl font-extrabold tracking-tight md:text-4xl">{title}</h1>
          <p className="mt-3 max-w-2xl text-base text-muted-foreground md:text-lg">{blurb}</p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 py-10 md:py-12">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">…</p>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed bg-muted/20 p-10 text-center">
            <p className="text-muted-foreground">
              {t("blog.empty") !== "blog.empty" ? t("blog.empty") : "New articles are coming soon."}
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((post, i) => {
              const cover = mediaUrl(post.cover_image_url);
              return (
                <LocaleLink
                  key={post.id}
                  path={`/blog/${post.slug}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border bg-card transition hover:-translate-y-0.5 hover:shadow-md"
                  style={{ animationDelay: `${i * 40}ms` }}
                >
                  <div className="aspect-[16/9] max-h-40 overflow-hidden bg-muted">
                    {cover ? (
                      <img
                        src={cover}
                        alt={post.cover_image_alt || post.title}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center bg-gradient-to-br from-primary/20 to-primary/5">
                        <BookOpen className="h-8 w-8 text-primary/50" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    {post.published_at ? (
                      <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground" dir="ltr">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatBlogDate(post.published_at)}
                      </div>
                    ) : null}
                    <h2 className="font-display text-xl font-bold tracking-tight group-hover:text-primary">
                      {post.title}
                    </h2>
                    {post.excerpt ? (
                      <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{post.excerpt}</p>
                    ) : null}
                    <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-primary">
                      {t("blog.read_more") !== "blog.read_more" ? t("blog.read_more") : "Read more"}
                      <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </LocaleLink>
              );
            })}
          </div>
        )}
      </div>
    </PageShell>
  );
}
