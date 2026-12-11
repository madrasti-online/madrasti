import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageShell } from "@/components/site/SiteHeader";
import { COMPANY } from "@/lib/legal-docs";
import { fetchLegalBundle, type LegalCompany } from "@/lib/legal-api";
import { useLang } from "@/lib/i18n";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us — Madrasti" },
      { name: "description", content: "Contact the Madrasti.online support team." },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  const { t } = useLang();
  const [company, setCompany] = useState<LegalCompany>(COMPANY);
  useEffect(() => {
    void fetchLegalBundle().then((b) => setCompany(b.company));
  }, []);

  return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{t("Help & Trust")}</p>
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight">{t("Contact Us")}</h1>
        <p className="mt-4 text-muted-foreground">
          {t("Whether you are a parent, learner, school, teacher or independent tutor, we welcome your questions about Madrasti.online.")}
        </p>

        <div className="mt-8 space-y-4 rounded-2xl border bg-card p-6">
          <div>
            <p className="text-sm font-semibold text-foreground">{t("General support")}</p>
            <a className="text-primary hover:underline" href={`mailto:${company.supportEmail}`}>
              {company.supportEmail}
            </a>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">{t("Privacy")}</p>
            <a className="text-primary hover:underline" href={`mailto:${company.privacyEmail}`}>
              {company.privacyEmail}
            </a>
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">{t("Company")}</p>
            <p className="text-sm text-muted-foreground">
              {company.legalName} · {t("Company No.")} {company.number}
              <br />
              {company.office}
            </p>
          </div>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          {t("For child safety concerns, use")}{" "}
          <Link to="/report" className="font-semibold text-primary hover:underline">
            {t("Report a Concern")}
          </Link>
          . {t("See also our")}{" "}
          <Link to="/complaints" className="font-semibold text-primary hover:underline">
            {t("Complaints")}
          </Link>{" "}
          {t("and")}{" "}
          <Link to="/privacy" className="font-semibold text-primary hover:underline">
            {t("Privacy Policy")}
          </Link>
          .
        </p>
      </div>
    </PageShell>
  );
}
