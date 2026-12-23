import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";
import { PricingWizard, type PricingRate } from "@/components/site/PricingWizard";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";
import { API_BASE } from "@/lib/api";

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
  const [rates, setRates] = useState<PricingRate[]>([]);
  const [commission, setCommission] = useState(30);

  useEffect(() => {
    void fetch(`${API_BASE}/pricing/catalog`)
      .then((res) => (res.ok ? res.json() : { rates: [] }))
      .then((data: { rates?: PricingRate[]; tutor_commission_percent?: number }) => {
        setRates(Array.isArray(data.rates) ? data.rates : []);
        if (typeof data.tutor_commission_percent === "number") setCommission(data.tutor_commission_percent);
      })
      .catch(() => setRates([]));
  }, []);

  return (
    <PageShell>
      <div className="mx-auto max-w-5xl px-6 py-12">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {label("pricing.wizard_title", "See your price")}
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          {label("pricing.wizard_blurb", "Say who this is for. We ask a few questions and show the total.")}
        </p>
        <PricingWizard rates={rates} commissionPercent={commission} />
      </div>
    </PageShell>
  );
}
