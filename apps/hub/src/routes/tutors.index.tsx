import { createFileRoute, Link } from "@tanstack/react-router";
import { redirectLegacyPublic } from "@/lib/legacy-public-redirect";

import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ClipboardList } from "lucide-react";
import { tutors as catalogTutors } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { Chip, Initials, Stars } from "@/components/site/bits";
import { fetchTutors, mediaUrl } from "@/lib/api";
import { getPublicLocaleOverride, useLang } from "@/lib/i18n";
import { readSearchParam } from "@/lib/teaching-catalog";
import { selfStudyApi } from "@/lib/self-study-api";

export const Route = createFileRoute("/tutors/")({
  beforeLoad: async () => redirectLegacyPublic("/tutors"),
});

function TutorsPage() {
  const { t, lang } = useLang();
  const isAr = (getPublicLocaleOverride() ?? lang) === "ar";
  const subject = readSearchParam("subject");
  const language = readSearchParam("language");
  const q = readSearchParam("q");
  const { data, isLoading, isError } = useQuery({
    queryKey: ["directory-tutors", subject, language, q, isAr],
    queryFn: () => {
      const params: { subject?: string; language?: string; q?: string; lang: string } = { lang: isAr ? "ar" : "en" };
      if (subject) params.subject = subject;
      if (language) params.language = language;
      if (q) params.q = q;
      return fetchTutors(params);
    },
    staleTime: 60_000,
  });
  const ssStatus = useQuery({
    queryKey: ["self-study-public-status"],
    queryFn: () => selfStudyApi.publicStatus(),
    retry: false,
    staleTime: 60_000,
  });
  const showAssessment = Boolean(
    ssStatus.data?.module_enabled && ssStatus.data?.public_assessment_enabled,
  );
  const assessmentTitle = isAr ? "اكتشف مستوى طفلك في اللغة العربية" : "Discover Your Child’s Arabic Level";

  const apiList = data ?? [];
  const list =
    apiList.length > 0
      ? apiList.map((tutor) => ({
          slug: tutor.slug,
          name: (isAr || tutor.display_lang === "ar") && tutor.display_name_ar ? tutor.display_name_ar : tutor.display_name,
          headline: tutor.bio || tutor.subjects || "",
          subjects: (tutor.subjects || "").split(/[,،]/).map((s) => s.trim()).filter(Boolean),
          rating: 5,
          reviews: 0,
          price: tutor.rate_from_gbp != null ? `from £${tutor.rate_from_gbp}/hr` : "",
          verified: tutor.is_verified,
          featured: Boolean(tutor.is_featured),
          photo_url: mediaUrl(tutor.photo_url) || null,
        }))
      : catalogTutors.map((tutor) => ({ ...tutor, verified: true, featured: false, photo_url: null as string | null }));

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-6 py-12">
        <h1 className="reveal text-4xl font-extrabold">{t("Find a tutor")}</h1>
        <p className="mt-2 text-muted-foreground">
          {isLoading ? "Loading…" : `${list.length} tutors`}
          {isError ? " · sample catalogue (API offline)" : ""}
        </p>
        {showAssessment ? (
          <Link
            to="/self-study/assessment"
            className="reveal mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-5 py-4 transition-colors hover:border-primary/40 hover:bg-primary/10"
          >
            <span className="inline-flex items-center gap-2 font-semibold text-foreground">
              <ClipboardList className="h-5 w-5 text-primary" />
              {assessmentTitle}
            </span>
            <span className="text-sm font-medium text-primary">
              {isAr ? "ابدأ التقييم المجاني" : "Start free assessment"}
            </span>
          </Link>
        ) : null}
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {list.map((tutor, k) => (
            <Link
              key={tutor.slug}
              to="/tutors/$slug"
              params={{ slug: tutor.slug }}
              className="reveal rounded-3xl border bg-card p-5 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
              style={{ transitionDelay: `${Math.min(k, 12) * 40}ms` }}
            >
              <div className="flex items-center gap-3">
                <Initials name={tutor.name} src={"photo_url" in tutor ? tutor.photo_url : null} />
                <div>
                  <div className="flex items-center gap-1 font-semibold">
                    {tutor.name}
                    {tutor.verified ? <BadgeCheck className="h-4 w-4 text-primary" /> : null}
                    {"featured" in tutor && tutor.featured ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">Featured</span>
                    ) : null}
                  </div>
                  {"rating" in tutor && tutor.reviews ? (
                    <Stars value={Number(tutor.rating)} reviews={Number(tutor.reviews)} />
                  ) : null}
                </div>
              </div>
              {tutor.headline ? <p className="mt-3 text-sm text-muted-foreground">{tutor.headline}</p> : null}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tutor.subjects.map((s) => (
                  <Chip key={s}>{s}</Chip>
                ))}
              </div>
              {tutor.price ? <b className="mt-3 block text-primary">{tutor.price}</b> : null}
            </Link>
          ))}
        </div>
      </div>
    </PageShell>
  );
}

export { TutorsPage as TutorsIndexPage };
