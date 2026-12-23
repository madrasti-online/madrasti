import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";
import { LocaleLink } from "@/components/site/LocaleLink";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";
import { API_BASE } from "@/lib/api";

type Rate = {
  code: string;
  name: string;
  description: string;
  price_gbp: number;
  unit: string;
};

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
  const [rates, setRates] = useState<Rate[]>([]);

  useEffect(() => {
    void fetch(`${API_BASE}/pricing/catalog`)
      .then((res) => (res.ok ? res.json() : { rates: [] }))
      .then((data: { rates?: Rate[] }) => setRates(Array.isArray(data.rates) ? data.rates : []))
      .catch(() => setRates([]));
  }, []);

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-6 py-12">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">{label("pricing.title", "Pricing")}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {label("pricing.blurb", "Yearly school core, add-ons, and prepaid family hours. Payment is by bank transfer.")}
        </p>
        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rates.map((rate) => (
            <article key={rate.code} className="rounded-2xl border bg-card p-5">
              <h2 className="text-lg font-bold">{rate.name}</h2>
              <p className="mt-2 text-2xl font-extrabold text-primary">
                £{Number(rate.price_gbp).toFixed(2)}
                <span className="ms-1 text-sm font-medium text-muted-foreground">/ {rate.unit}</span>
              </p>
              <p className="mt-3 text-sm text-muted-foreground">{rate.description}</p>
            </article>
          ))}
        </div>
        <div className="mt-8">
          <LocaleLink
            path="/register/school"
            className="inline-flex rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            {label("pricing.get_started", "Get started")}
          </LocaleLink>
        </div>
      </div>
    </PageShell>
  );
}
