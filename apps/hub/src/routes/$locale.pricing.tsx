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
  const [trialEnabled, setTrialEnabled] = useState(false);
  const [trialDays, setTrialDays] = useState(30);

  useEffect(() => {
    void fetch(`${API_BASE}/pricing/catalog`)
      .then((res) => (res.ok ? res.json() : { rates: [] }))
      .then((data: { rates?: PricingRate[]; tutor_commission_percent?: number; trial?: { enabled?: boolean; days?: number } }) => {
        setRates(Array.isArray(data.rates) ? data.rates : []);
        if (typeof data.tutor_commission_percent === "number") setCommission(data.tutor_commission_percent);
        setTrialEnabled(Boolean(data.trial?.enabled));
        if (typeof data.trial?.days === "number") setTrialDays(data.trial.days);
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
          {label("pricing.wizard_blurb", "Choose school or tutor. Students join a class and pay the fee shown on that class.")}
        </p>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {label("pricing.student_note", "Students do not buy a platform plan. They enroll in a class and pay the fee shown there.")}
        </p>
        <PricingWizard rates={rates} commissionPercent={commission} trialEnabled={trialEnabled} trialDays={trialDays} />
      </div>
    </PageShell>
  );
}
