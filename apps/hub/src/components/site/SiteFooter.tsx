import { useEffect, useState } from "react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { COMPANY } from "@/lib/legal-docs";
import { fetchLegalBundle, type LegalCompany } from "@/lib/legal-api";
import { useLang } from "@/lib/i18n";
import { LocaleLink } from "@/components/site/LocaleLink";

const explore = [
  { label: "Find a School", key: "footer.find_school", path: "/schools" },
  { label: "Find a Tutor", key: "footer.find_tutor", path: "/tutors" },
  { label: "Online Classes", key: "footer.online_classes", path: "/classes" },
  { label: "Marketplace", key: "footer.marketplace", path: "/marketplace" },
  { label: "Pricing", key: "footer.pricing", path: "/pricing" },
  { label: "Blog", key: "footer.blog", path: "/blog" },
];

const partners = [
  { label: "Register a School", key: "footer.register_school", path: "/register/school" },
  { label: "Become a Tutor", key: "footer.become_tutor", path: "/register/tutor" },
  { label: "Sign In", key: "nav.sign_in", path: "/auth" },
];

const help = [
  { label: "FAQ", key: "footer.faq", path: "/faq" },
  { label: "Legal & Trust", key: "footer.legal_trust", path: "/legal-policies" },
  { label: "Contact Us", key: "footer.contact", path: "/contact" },
  { label: "Report a Concern", key: "footer.report", path: "/report" },
  { label: "Cookie settings", key: "footer.cookie_settings", path: "/cookies#settings" },
];

const bottomLegal = [
  { label: "Privacy", key: "footer.privacy", path: "/privacy" },
  { label: "Terms", key: "footer.terms", path: "/terms" },
  { label: "Cookies", key: "footer.cookies", path: "/cookies" },
];

function labelOf(t: (k: string) => string, key: string, fallback: string) {
  const v = t(key);
  return v !== key ? v : t(fallback) !== fallback ? t(fallback) : fallback;
}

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
        <div className="flex flex-col items-start">
          <div className="inline-flex w-fit flex-col items-center">
            <LocaleLink path="/" className="inline-block" aria-label="Madrasti.online">
              <img src={logo.url} alt="Madrasti" className="h-12 w-auto" />
            </LocaleLink>
            <p className="mt-3 text-center text-sm font-medium text-foreground" dir="rtl" lang="ar">
              نتعلّم، ننتمي، ننمو
            </p>
            <p className="mt-1 text-center text-sm text-muted-foreground" dir="ltr" lang="en">
              Learning. Belonging. Growing.
            </p>
          </div>
        </div>

        <div>
          <b className="font-display">{labelOf(t, "footer.explore", "Explore")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {explore.map((item) => (
              <li key={item.path}>
                <LocaleLink path={item.path} className="transition-colors hover:text-primary">
                  {labelOf(t, item.key, item.label)}
                </LocaleLink>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <b className="font-display">{labelOf(t, "footer.partners", "For schools & tutors")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {partners.map((item) => (
              <li key={item.path}>
                <LocaleLink path={item.path} className="transition-colors hover:text-primary">
                  {labelOf(t, item.key, item.label)}
                </LocaleLink>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <b className="font-display">{labelOf(t, "footer.help", "Help & Trust")}</b>
          <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
            {help.map((item) => (
              <li key={item.path}>
                <LocaleLink
                  path={item.path}
                  className={
                    item.path === "/report"
                      ? "font-semibold text-foreground transition-colors hover:text-primary"
                      : "transition-colors hover:text-primary"
                  }
                >
                  {labelOf(t, item.key, item.label)}
                </LocaleLink>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label={labelOf(t, "legal.document", "Legal")} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {bottomLegal.map((item, i) => (
                <span key={item.path} className="inline-flex items-center gap-3">
                  {i > 0 && (
                    <span aria-hidden className="text-border">
                      ·
                    </span>
                  )}
                  <LocaleLink path={item.path} className="transition-colors hover:text-primary">
                    {labelOf(t, item.key, item.label)}
                  </LocaleLink>
                </span>
              ))}
            </nav>
          </div>
          <p className="max-w-xl leading-relaxed">
            © {year} {company.legalName}. {company.tradingName}{" "}
            {labelOf(t, "footer.is_operated_by", "is operated by")} {company.legalName},{" "}
            {labelOf(t, "footer.registered_in", "registered in England and Wales")},{" "}
            {labelOf(t, "footer.company_no", "company no.")} {company.number}.
          </p>
        </div>
      </div>
    </footer>
  );
}
