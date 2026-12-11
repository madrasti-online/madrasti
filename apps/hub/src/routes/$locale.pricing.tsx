import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";
import { LocaleLink } from "@/components/site/LocaleLink";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";

const SCHOOL_PACKAGES = [
  {
    id: "starter",
    nameKey: "pricing.starter",
    name: "Starter",
    price: "£29",
    lines: ["Up to 100 students", "1 branch · 5 GB", "Core modules", "Email support", "30-day trial"],
  },
  {
    id: "growth",
    nameKey: "pricing.growth",
    name: "Growth",
    price: "£79",
    lines: ["Up to 500 students", "3 branches · 25 GB", "Core + Finance + Admissions", "Priority support", "30-day trial"],
  },
  {
    id: "scale",
    nameKey: "pricing.scale",
    name: "Scale",
    price: "£149",
    lines: ["Unlimited students", "10 branches · 100 GB", "All modules", "Dedicated manager", "30-day trial"],
  },
] as const;

export const Route = createFileRoute("/$locale/pricing")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    return publicHead({
      locale: locale as PublicLocale,
      path: "/pricing",
      titleKey: "pricing.meta_title",
      descriptionKey: "pricing.meta_description",
    });
  },
  component: PricingPage,
});

function PricingPage() {
  const { t } = useLang();
  const label = (key: string, fallback: string) => (t(key) !== key ? t(key) : fallback);

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-6 py-12">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {label("pricing.title", "Pricing")}
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {label("pricing.blurb", "Transparent plans for schools, tutors and self-study families.")}
        </p>

        <section className="mt-12">
          <h2 className="text-2xl font-bold">{label("pricing.schools", "For schools")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {label("pricing.schools_blurb", "Choose a package that fits your weekend or community school.")}
          </p>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {SCHOOL_PACKAGES.map((pkg) => (
              <div key={pkg.id} className="rounded-2xl border bg-card p-5">
                <div className="text-lg font-bold">{label(pkg.nameKey, pkg.name)}</div>
                <div className="mt-2 text-2xl font-extrabold text-primary">
                  {pkg.price}
                  <span className="ms-1 text-sm font-medium text-muted-foreground">
                    {label("pricing.per_month", "/ month")}
                  </span>
                </div>
                <ul className="mt-4 space-y-1 text-sm">
                  {pkg.lines.map((f) => (
                    <li key={f}>• {f}</li>
                  ))}
                </ul>
                <LocaleLink
                  path="/register/school"
                  className="mt-5 inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                >
                  {label("pricing.get_started", "Get started")}
                </LocaleLink>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border bg-card p-6">
            <h2 className="text-xl font-bold">{label("pricing.tutors", "For tutors")}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {label("pricing.tutors_blurb", "Create your profile, get verified, and teach families online.")}
            </p>
            <LocaleLink path="/register/tutor" className="mt-4 inline-flex text-sm font-semibold text-primary">
              {label("nav.for_teachers", "For Teachers")} →
            </LocaleLink>
          </div>
          <div className="rounded-2xl border bg-card p-6">
            <h2 className="text-xl font-bold">{label("pricing.self_study", "Self-study")}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {label(
                "pricing.self_study_blurb",
                "Arabic learning and Quran memorisation plans for families — start with a free assessment.",
              )}
            </p>
            <LocaleLink path="/self-study/assessment" className="mt-4 inline-flex text-sm font-semibold text-primary">
              {label("home.assessment_cta", "Free Assessment")} →
            </LocaleLink>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
