import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { COMPANY } from "@/lib/legal-docs";
import { fetchLegalBundle, type LegalCompany } from "@/lib/legal-api";
import { useLang } from "@/lib/i18n";
import { LanguageToggle } from "@/components/site/LanguageToggle";

const explore = [
  { label: "Find a School", to: "/schools" as const },
  { label: "Find a Tutor", to: "/tutors" as const },
  { label: "Online Classes", to: "/classes" as const },
  { label: "Marketplace", to: "/marketplace" as const },
];

const partners = [
  { label: "Register a School", to: "/register/school" as const },
  { label: "Become a Tutor", to: "/register/tutor" as const },
  { label: "Sign In", to: "/auth" as const },
];

const help = [
  { label: "Legal & Trust", to: "/legal-policies" as const },
  { label: "Contact Us", to: "/contact" as const },
  { label: "Report a Concern", to: "/report" as const },
];

const bottomLegal = [
  { label: "Privacy", to: "/privacy" as const },
  { label: "Terms", to: "/terms" as const },
  { label: "Cookies", to: "/cookies" as const },
];

export function SiteFooter() {
  const { t } = useLang();
  const year = new Date().getFullYear();
  const [company, setCompany] = useState<LegalCompany>(COMPANY);

  useEffect(() => {
    void fetchLegalBundle().then((b) => setCompany(b.company));
  }, []);

  return (
    <footer className="mt-20 border-t bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-14 md:grid-cols-2 lg:grid-cols-4">
        <div>
          <Link to="/" className="inline-block" aria-label="Madrasti.online">
            <img src={logo.url} alt="Madrasti" className="h-12 w-auto" />
          </Link>
          <p className="mt-4 text-sm font-medium text-foreground">{t("Learning. Belonging. Growing.")}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Find schools, teachers, classes and learning resources near you.")}
          </p>
        </div>

        <div>
          <b className="font-display">{t("Explore")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {explore.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="transition-colors hover:text-primary">
                  {t(item.label)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <b className="font-display">{t("For schools & tutors")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {partners.map((item) => (
              <li key={item.to}>
                <Link to={item.to} className="transition-colors hover:text-primary">
                  {t(item.label)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <b className="font-display">{t("Help & Trust")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {help.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className={
                    item.to === "/report"
                      ? "font-semibold text-foreground transition-colors hover:text-primary"
                      : "transition-colors hover:text-primary"
                  }
                >
                  {t(item.label)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <LanguageToggle className="rounded-lg px-2 py-1.5" />
            <nav aria-label={t("Legal")} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {bottomLegal.map((item, i) => (
                <span key={item.to} className="inline-flex items-center gap-3">
                  {i > 0 && <span aria-hidden className="text-border">
                    ·
                  </span>}
                  <Link to={item.to} className="transition-colors hover:text-primary">
                    {t(item.label)}
                  </Link>
                </span>
              ))}
            </nav>
          </div>
          <p className="max-w-xl leading-relaxed">
            © {year} {company.legalName}. {company.tradingName} {t("is operated by")} {company.legalName},{" "}
            {t("registered in England and Wales")}, {t("company no.")} {company.number}.
          </p>
        </div>
      </div>
    </footer>
  );
}
