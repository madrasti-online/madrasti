import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { PageShell } from "@/components/site/SiteHeader";
import { LEGAL_DOCS, type LegalDoc, type LegalDocId } from "@/lib/legal-docs";
import { docFromBundle, fetchLegalBundle, type LegalBundle } from "@/lib/legal-api";
import { looksLikeHtml, sanitizeLegalHtml, sectionHtml } from "@/lib/legal-html";
import { useLang } from "@/lib/i18n";

function RichHtml({ html, className }: { html: string; className?: string }) {
  const safe = sanitizeLegalHtml(html);
  if (!safe) return null;
  return (
    <div
      className={
        className ||
        "legal-html space-y-3 text-[15px] leading-relaxed text-muted-foreground [&_a]:text-primary [&_a]:underline [&_li]:ms-5 [&_ol]:list-decimal [&_p]:mb-0 [&_strong]:text-foreground [&_ul]:list-disc"
      }
      dangerouslySetInnerHTML={{ __html: safe }}
    />
  );
}

function SectionBody({ section }: { section: { html?: string; body: string[] } }) {
  const html = sectionHtml(section);
  if (html) return <RichHtml html={html} />;
  return null;
}

function useLegalBundleState() {
  const [bundle, setBundle] = useState<LegalBundle>({
    company: {
      tradingName: "Madrasti.online",
      legalName: "VoxBulk Ltd",
      number: "17096983",
      office: "128 City Road, London, United Kingdom, EC1V 2NX",
      supportEmail: "hello@madrasti.online",
      privacyEmail: "privacy@madrasti.online",
      safeguardingEmail: "safeguarding@madrasti.online",
    },
    docs: LEGAL_DOCS,
  });
  useEffect(() => {
    void fetchLegalBundle().then(setBundle);
  }, []);
  return bundle;
}

function DocSwitcher({ active, docs }: { active: LegalDocId; docs: LegalDoc[] }) {
  const { t } = useLang();
  const legal = docs.filter((d) => d.group === "legal");
  const trust = docs.filter((d) => d.group === "trust");
  return (
    <div className="border-b bg-card/80">
      <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-8">
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{t("Legal")}</p>
            <nav aria-label={t("Legal")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {legal.map((d) => (
                <Link
                  key={d.id}
                  to={d.path}
                  className={
                    d.id === active
                      ? "font-semibold text-primary underline decoration-2 underline-offset-8"
                      : "text-muted-foreground transition-colors hover:text-foreground"
                  }
                  aria-current={d.id === active ? "page" : undefined}
                >
                  {t(d.navLabel)}
                </Link>
              ))}
            </nav>
          </div>
          <div className="hidden h-8 w-px bg-border lg:block" aria-hidden />
          <div className="min-w-0">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{t("Trust & Safety")}</p>
            <nav aria-label={t("Trust & Safety")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {trust.map((d) => (
                <Link
                  key={d.id}
                  to={d.path}
                  className={
                    d.id === active
                      ? "font-semibold text-primary underline decoration-2 underline-offset-8"
                      : "text-muted-foreground transition-colors hover:text-foreground"
                  }
                  aria-current={d.id === active ? "page" : undefined}
                >
                  {t(d.navLabel)}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegalDocumentPage({ docId }: { docId: LegalDocId }) {
  const { t } = useLang();
  const bundle = useLegalBundleState();
  const doc = docFromBundle(bundle, docId);
  const company = bundle.company;
  const [activeSection, setActiveSection] = useState(doc.sections[0]?.id ?? "");
  const [tocOpen, setTocOpen] = useState(false);

  const sectionIds = useMemo(() => doc.sections.map((s) => s.id), [doc]);

  useEffect(() => {
    setActiveSection(doc.sections[0]?.id ?? "");
    setTocOpen(false);
    window.scrollTo(0, 0);
  }, [doc.id, doc.sections]);

  useEffect(() => {
    const els = sectionIds
      .map((id) => document.getElementById(`legal-${id}`))
      .filter((el): el is HTMLElement => !!el);
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id.replace(/^legal-/, ""));
        }
      },
      { rootMargin: "-20% 0px -60% 0px", threshold: [0, 0.25, 1] },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sectionIds, doc.id]);

  const actionLinks =
    docId === "safeguarding" || docId === "verification" ? (
      <Link to="/report" className="font-semibold text-primary hover:underline">
        {t("Report a Concern")}
      </Link>
    ) : docId === "complaints" || docId === "refunds" || docId === "terms" ? (
      <Link to="/contact" className="font-semibold text-primary hover:underline">
        {t("Contact Us")}
      </Link>
    ) : docId === "cookies" ? (
      <Link to="/privacy" className="font-semibold text-primary hover:underline">
        {t("Privacy Policy")}
      </Link>
    ) : (
      <a href={`mailto:${company.privacyEmail}`} className="font-semibold text-primary hover:underline">
        {company.privacyEmail}
      </a>
    );

  return (
    <PageShell>
      <div className="border-b bg-secondary/40">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 py-10 sm:px-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{t("Legal & Trust")}</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {t("Learning with confidence.")}
            </h1>
            <p className="mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
              {t("Read our policies, manage your privacy preferences or get in touch with our team.")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <Link
              to="/contact"
              className="rounded-full border bg-card px-4 py-2 font-semibold transition-colors hover:border-primary hover:text-primary"
            >
              {t("Contact Us")}
            </Link>
            <Link
              to="/report"
              className="rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
            >
              {t("Report a Concern")}
            </Link>
          </div>
        </div>
      </div>

      <DocSwitcher active={docId} docs={bundle.docs} />

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-12 lg:px-6 lg:py-14">
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <button
            type="button"
            className="mb-3 flex w-full items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm font-semibold lg:hidden"
            aria-expanded={tocOpen}
            onClick={() => setTocOpen((o) => !o)}
          >
            {t("On this page")}
            <span aria-hidden className="text-muted-foreground">
              {tocOpen ? "−" : "+"}
            </span>
          </button>
          <div className={`${tocOpen ? "block" : "hidden"} lg:block`}>
            <p className="mb-3 hidden text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground lg:block">
              {t("On this page")}
            </p>
            <nav aria-label={t("On this page")} className="space-y-1">
              {doc.sections.map((s) => (
                <a
                  key={s.id}
                  href={`#legal-${s.id}`}
                  onClick={() => setTocOpen(false)}
                  className={`block rounded-lg px-3 py-2 text-sm transition-colors ${
                    activeSection === s.id
                      ? "bg-secondary font-semibold text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {s.title.replace(/^\d+\.\s*/, "")}
                </a>
              ))}
            </nav>
            <div className="mt-6 space-y-2 border-t pt-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">{t("Related")}</p>
              <div>{actionLinks}</div>
              <Link to="/legal-policies" className="block text-muted-foreground hover:text-primary">
                {t("All legal links")}
              </Link>
            </div>
          </div>
        </aside>

        <article className="min-w-0">
          <p className="inline-flex rounded-full bg-secondary px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
            {t("Legal document")}
          </p>
          <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">{t(doc.title)}</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            {company.legalName} · {t("Company No.")} {company.number}
            <span className="mx-2 text-border">·</span>
            {t("Effective")}: {doc.effective}
            <span className="mx-2 text-border">·</span>
            {t("Last updated")}: {doc.lastUpdated}
          </p>
          <div className="mt-6 rounded-2xl border border-primary/20 bg-secondary/50 p-5 text-[15px] leading-relaxed text-foreground">
            {looksLikeHtml(doc.summary) ? (
              <RichHtml
                html={doc.summary}
                className="legal-html space-y-2 text-[15px] leading-relaxed text-foreground [&_a]:text-primary [&_a]:underline [&_p]:mb-0"
              />
            ) : (
              doc.summary
            )}
          </div>

          <div className="mt-10 space-y-10">
            {doc.sections.map((section) => (
              <section key={section.id} id={`legal-${section.id}`} className="scroll-mt-28">
                <h3 className="border-s-4 border-primary ps-3 font-display text-xl font-bold text-foreground">
                  {section.title}
                </h3>
                <div className="mt-4 space-y-3 text-[15px]">
                  <SectionBody section={section} />
                </div>
              </section>
            ))}
          </div>

          <div className="mt-12 rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
            <p>
              {company.tradingName} {t("is operated by")} {company.legalName}. {t("Registered in England and Wales")} ·{" "}
              {t("Company No.")} {company.number}.
            </p>
            <p className="mt-1">
              {t("Registered office")}: {company.office}
            </p>
          </div>
        </article>
      </div>
    </PageShell>
  );
}

export function LegalHubPage() {
  const { t } = useLang();
  const bundle = useLegalBundleState();
  const legal = bundle.docs.filter((d) => d.group === "legal");
  const trust = bundle.docs.filter((d) => d.group === "trust");
  const company = bundle.company;

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">{t("Legal & Trust")}</p>
        <h1 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">{t("Learning with confidence.")}</h1>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          {t("Read our policies, manage your privacy preferences or get in touch with our team.")}
        </p>

        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          <div>
            <h2 className="font-display text-lg font-bold">{t("Legal")}</h2>
            <ul className="mt-4 space-y-2">
              {legal.map((d) => (
                <li key={d.id}>
                  <Link to={d.path} className="text-primary hover:underline">
                    {t(d.navLabel)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="font-display text-lg font-bold">{t("Trust & Safety")}</h2>
            <ul className="mt-4 space-y-2">
              {trust.map((d) => (
                <li key={d.id}>
                  <Link to={d.path} className="text-primary hover:underline">
                    {t(d.navLabel)}
                  </Link>
                </li>
              ))}
              <li>
                <Link to="/contact" className="text-primary hover:underline">
                  {t("Contact Us")}
                </Link>
              </li>
              <li>
                <Link to="/report" className="text-primary hover:underline">
                  {t("Report a Concern")}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <p className="mt-12 text-sm text-muted-foreground">
          {company.tradingName} {t("is a trading name of")} {company.legalName}. {t("Registered in England and Wales")} ·{" "}
          {t("Company No.")} {company.number}.
        </p>
        <p className="text-sm text-muted-foreground">
          {t("Registered office")}: {company.office}
        </p>
      </div>
    </PageShell>
  );
}
