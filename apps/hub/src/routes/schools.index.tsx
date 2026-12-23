import { createFileRoute, Link } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { useQuery } from "@tanstack/react-query";
import { MapPin, BadgeCheck } from "lucide-react";
import { schools as catalogSchools } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip } from "@/components/site/bits";
import { fetchSchools } from "@/lib/api";
import { getPublicLocaleOverride, useLang } from "@/lib/i18n";
import { readSearchParam, teachingLabel } from "@/lib/teaching-catalog";

export const Route = createFileRoute("/schools/")({
  beforeLoad: async () => redirectLegacyPublic("/schools"),
});

function SchoolsPage() {
  const { t, lang } = useLang();
  const uiLang = (getPublicLocaleOverride() ?? lang) === "ar" ? "ar" : "en";
  const subject = readSearchParam("subject");
  const language = readSearchParam("language");
  const q = readSearchParam("q");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["directory-schools", subject, language, q, uiLang],
    queryFn: () => {
      const params: { subject?: string; language?: string; q?: string; lang: string; limit: number } = { lang: uiLang, limit: 96 };
      if (subject) params.subject = subject;
      if (language) params.language = language;
      if (q) params.q = q;
      return fetchSchools(params);
    },
    staleTime: 60_000,
  });

  const apiList = data ?? [];
  const fallback = catalogSchools.map((s) => ({
    id: 0,
    name: s.name,
    slug: s.slug,
    city: s.city,
    country_code: null as string | null,
    description: s.subjects?.join(", "),
    is_verified: true,
    subjects: s.subjects,
    img: s.img,
  }));

  const list =
    apiList.length > 0 || subject || language || q
      ? apiList.map((s) => ({
          id: s.id,
          name: (uiLang === "ar" && s.name_ar ? s.name_ar : s.name),
          slug: s.slug,
          city: s.city,
          country_code: s.country_code,
          description: s.description,
          is_verified: s.is_verified,
          is_trusted: Boolean(s.is_trusted),
          is_featured: Boolean(s.is_featured),
          subjects: (s.teaching || []).map((row) => teachingLabel(row, uiLang, s.display_lang)),
          img: undefined as string | undefined,
        }))
      : fallback.map((s) => ({ ...s, is_featured: false, is_trusted: false }));

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="reveal text-4xl font-extrabold">{t("Schools near you")}</h1>
            <p className="mt-2 text-muted-foreground">
              {isLoading ? t("Loading…") || "Loading…" : `${list.length} listings`}
              {subject ? ` · ${subject}` : ""}
              {isError ? " · showing sample catalogue (API offline)" : ""}
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            <a href="/en/schools" className="rounded-full border px-3 py-1">EN</a>
            <a href="/ar/schools" className="rounded-full border px-3 py-1">AR</a>
          </div>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {list.map((s, k) => (
            <Link
              key={`${s.slug}-${k}`}
              to="/schools/$slug"
              params={{ slug: s.slug }}
              className="reveal group overflow-hidden rounded-3xl border bg-card transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
              style={{ transitionDelay: `${Math.min(k, 12) * 40}ms` }}
            >
              {s.img ? (
                <img src={s.img} alt={s.name} className="h-44 w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              ) : (
                <div className="flex h-44 items-center justify-center bg-gradient-to-br from-emerald-50 to-teal-100 text-4xl font-bold text-teal-800">
                  {s.name.slice(0, 1)}
                </div>
              )}
              <div className="p-5">
                <h2 className="flex items-center gap-1 font-display text-lg font-bold">
                  {s.name}
                  {s.is_verified ? <BadgeCheck className="h-4 w-4 text-primary" /> : null}
                  {s.is_trusted ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Trusted</span> : null}
                  {"is_featured" in s && s.is_featured ? (
                    <span className="ms-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">Featured</span>
                  ) : null}
                </h2>
                <div className="mt-1 flex gap-3 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {[s.city, s.country_code].filter(Boolean).join(", ") || "—"}
                  </span>
                </div>
                {s.subjects?.length ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {s.subjects.slice(0, 4).map((x) => (
                      <Chip key={x}>{x}</Chip>
                    ))}
                  </div>
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </PageShell>
  );
}

export { SchoolsPage as SchoolsIndexPage };
