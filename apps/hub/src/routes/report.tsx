import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageShell } from "@/components/site/SiteHeader";
import { COMPANY } from "@/lib/legal-docs";
import { fetchLegalBundle, type LegalCompany } from "@/lib/legal-api";
import { useLang } from "@/lib/i18n";

export const Route = createFileRoute("/report")({
  head: () => ({
    meta: [
      { title: "Report a Concern — Madrasti" },
      {
        name: "description",
        content: "Report a child safety or safeguarding concern about Madrasti.online.",
      },
      { name: "robots", content: "index,follow" },
    ],
  }),
  component: ReportPage,
});

function ReportPage() {
  const { t } = useLang();
  const [company, setCompany] = useState<LegalCompany>(COMPANY);
  useEffect(() => {
    void fetchLegalBundle().then((b) => setCompany(b.company));
  }, []);

  const mailSubject = encodeURIComponent("Madrasti safeguarding concern");
  const mailBody = encodeURIComponent(
    "Type of concern:\n\nWhat happened (relevant details only):\n\nSchool, tutor or account concerned (if known):\n\nYour name (optional):\n\nYour email (optional):\n",
  );
  const mailto = `mailto:${company.safeguardingEmail}?subject=${mailSubject}&body=${mailBody}`;

  return (
    <PageShell>
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{t("Trust & Safety")}</p>
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight">{t("Report a Concern")}</h1>
        <p className="mt-4 text-muted-foreground">
          {t(
            "If you are worried about a child's safety, inappropriate behaviour, harmful content or another serious concern involving Madrasti, you can email our safeguarding team. You do not need to be signed in.",
          )}
        </p>

        <div className="mt-6 rounded-2xl border border-amber-300/60 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-50">
          <p className="font-semibold">{t("Immediate danger?")}</p>
          <p className="mt-1">
            {t("In the UK, call 999. Outside the UK, contact local emergency services. Do not wait for an online response.")}
          </p>
        </div>

        <div className="mt-8 rounded-2xl border bg-card p-6">
          <p className="text-sm text-muted-foreground">
            {t("Email our safeguarding contact with a short description of what happened. Do not include passwords or payment card details.")}
          </p>
          <a
            href={mailto}
            className="mt-5 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
          >
            {t("Email safeguarding team")}
          </a>
          <p className="mt-4 text-sm">
            <a className="font-semibold text-primary hover:underline" href={`mailto:${company.safeguardingEmail}`}>
              {company.safeguardingEmail}
            </a>
          </p>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          {t("Read our")}{" "}
          <Link to="/safeguarding" className="font-semibold text-primary hover:underline">
            {t("Safeguarding")}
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
