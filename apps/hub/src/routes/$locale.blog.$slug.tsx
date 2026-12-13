import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { PageShell } from "@/components/site/SiteHeader";
import { LocaleLink } from "@/components/site/LocaleLink";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { absolutePublicUrl, publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";
import { usePublicI18n } from "@/lib/public-i18n";
import { API_BASE, mediaUrl } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { ArrowLeft, Calendar, User } from "lucide-react";

type BlogPost = {
  id: number;
  slug: string;
  title: string;
  excerpt?: string | null;
  body_html: string;
  cover_image_url?: string | null;
  cover_image_alt?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  published_at?: string | null;
  author_name?: string | null;
  is_published?: boolean;
  preview?: boolean;
};

function blogFetchHeaders(): HeadersInit {
  const h: Record<string, string> = {};
  const token = typeof window !== "undefined" ? getAccessToken() : null;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function blogPostUrl(slug: string, locale: string, preview: boolean) {
  const qs = new URLSearchParams({ locale });
  if (preview) qs.set("preview", "1");
  return `${API_BASE}/modules/blog/posts/${encodeURIComponent(slug)}?${qs}`;
}

export const Route = createFileRoute("/$locale/blog/$slug")({
  validateSearch: (search: Record<string, unknown>) => ({
    preview: search.preview === "1" || search.preview === 1 || search.preview === true ? "1" : undefined,
  }),
  loader: async ({ params, location }) => {
    const locale = params.locale as string;
    const slug = params.slug as string;
    const preview = new URLSearchParams(location.searchStr || "").get("preview") === "1";
    if (!isPublicLocale(locale)) return { post: null as BlogPost | null, preview };
    // Draft preview needs the admin bearer token (browser only) — skip SSR fetch for preview.
    if (preview) return { post: null as BlogPost | null, preview };
    try {
      const res = await fetch(blogPostUrl(slug, locale, false));
      if (!res.ok) return { post: null as BlogPost | null, preview };
      return { post: (await res.json()) as BlogPost, preview };
    } catch {
      return { post: null as BlogPost | null, preview };
    }
  },
  head: ({ params, loaderData }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    const post = loaderData?.post;
    const isPreview = Boolean(loaderData?.preview);
    if (!post || isPreview) {
      return publicHead({
        locale: locale as PublicLocale,
        path: `/blog/${params.slug}`,
        titleKey: "blog.meta_title",
        descriptionKey: "blog.meta_description",
        noindex: true,
      });
    }
    const title = post.seo_title || post.title;
    const description = post.seo_description || post.excerpt || "";
    const canonical = absolutePublicUrl(locale as PublicLocale, `/blog/${post.slug}`);
    const cover = mediaUrl(post.cover_image_url) || undefined;
    const meta: Record<string, string>[] = [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "article" },
      { property: "og:url", content: canonical },
      { property: "og:locale", content: locale },
      { name: "twitter:card", content: "summary_large_image" },
    ];
    if (cover) {
      meta.push({ property: "og:image", content: cover });
      meta.push({ name: "twitter:image", content: cover });
    }
    return {
      meta,
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: BlogPostPage,
});

function BlogPostPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const preview = search.preview === "1";
  const { t } = useLang();
  const { locale } = usePublicI18n();
  const loaderPost = Route.useLoaderData()?.post;
  const { data, isError, isLoading } = useQuery({
    queryKey: ["blog-post", locale, slug, preview ? "preview" : "live"],
    queryFn: async () => {
      const res = await fetch(blogPostUrl(slug, locale, preview), { headers: blogFetchHeaders() });
      if (!res.ok) throw new Error("Not found");
      return (await res.json()) as BlogPost;
    },
    initialData: preview ? undefined : loaderPost || undefined,
    retry: false,
  });
  const post = data || (!preview ? loaderPost : null);
  if (isLoading && !post) {
    return (
      <PageShell>
        <div className="mx-auto max-w-3xl px-6 py-20 text-center text-muted-foreground">…</div>
      </PageShell>
    );
  }
  if (!post || isError) {
    return (
      <PageShell>
        <div className="mx-auto max-w-3xl px-6 py-20 text-center">
          <h1 className="font-display text-3xl font-bold">404</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {preview
              ? "Draft preview needs an admin session on this browser, or the post was not found."
              : "This article is not published yet."}
          </p>
          <LocaleLink path="/blog" className="mt-4 inline-flex text-primary underline">
            {t("blog.back") !== "blog.back" ? t("blog.back") : "Back to blog"}
          </LocaleLink>
        </div>
      </PageShell>
    );
  }
  const cover = mediaUrl(post.cover_image_url);
  const coverAlt = post.cover_image_alt || post.title;
  const showDraftBanner = preview || post.preview || post.is_published === false;

  return (
    <PageShell>
      <article>
        {showDraftBanner ? (
          <div className="border-b bg-amber-500/15 px-4 py-2 text-center text-sm font-medium text-amber-950 dark:text-amber-100">
            Draft preview — not visible on the public blog until Published is turned on and saved.
          </div>
        ) : null}
        <div className="relative overflow-hidden border-b">
          {cover ? (
            <div className="absolute inset-0">
              <img src={cover} alt="" className="h-full w-full object-cover opacity-25" aria-hidden />
              <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/80 to-background" />
            </div>
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/15 via-background to-background" />
          )}
          <div className="relative mx-auto max-w-3xl px-6 py-14 md:py-20">
            <LocaleLink
              path="/blog"
              className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="h-4 w-4" />
              {t("blog.back") !== "blog.back" ? t("blog.back") : "Back to blog"}
            </LocaleLink>
            <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight md:text-5xl">{post.title}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
              {post.published_at ? (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" />
                  {new Date(post.published_at).toLocaleDateString(locale)}
                </span>
              ) : null}
              {post.author_name ? (
                <span className="inline-flex items-center gap-1.5">
                  <User className="h-4 w-4" />
                  {post.author_name}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {cover ? (
          <div className="mx-auto max-w-4xl px-6 pt-8">
            <img
              src={cover}
              alt={coverAlt}
              className="aspect-[21/9] w-full rounded-2xl object-cover shadow-lg"
            />
          </div>
        ) : null}

        <div
          className="blog-prose mx-auto max-w-3xl px-6 py-10 text-base leading-relaxed text-foreground [&_a]:text-primary [&_a]:underline [&_h2]:mt-10 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h3]:mt-8 [&_h3]:font-display [&_h3]:text-xl [&_h3]:font-bold [&_img]:my-6 [&_img]:rounded-xl [&_li]:my-1 [&_ol]:my-4 [&_ol]:list-decimal [&_ol]:ps-6 [&_p]:my-4 [&_ul]:my-4 [&_ul]:list-disc [&_ul]:ps-6"
          dangerouslySetInnerHTML={{ __html: post.body_html || "" }}
        />
      </article>
    </PageShell>
  );
}
