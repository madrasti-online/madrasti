import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/site/SiteHeader";
import { isPublicLocale, type PublicLocale } from "@/lib/public-locales";
import { publicHead } from "@/lib/public-seo";
import { useLang } from "@/lib/i18n";
import { usePublicI18n } from "@/lib/public-i18n";

const faqModules = import.meta.glob("../locales/faq/*.json", { eager: true }) as Record<
  string,
  { default: FaqFile } | FaqFile
>;

type FaqItem = { id: string; question: string; answer: string };
type FaqFile = { locale: string; items: FaqItem[] };

const FAQ_BY_LOCALE: Partial<Record<string, FaqFile>> = {};
for (const mod of Object.values(faqModules)) {
  const data = ("default" in mod ? mod.default : mod) as FaqFile;
  if (data?.locale) FAQ_BY_LOCALE[data.locale] = data;
}

export const Route = createFileRoute("/$locale/faq")({
  head: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) return {};
    return publicHead({
      locale: locale as PublicLocale,
      path: "/faq",
      titleKey: "faq.meta_title",
      descriptionKey: "faq.meta_description",
    });
  },
  component: FaqPage,
});

function FaqPage() {
  const { t } = useLang();
  const { locale } = usePublicI18n();
  const file = FAQ_BY_LOCALE[locale] ?? FAQ_BY_LOCALE["en"];
  const items = file?.items ?? [];

  return (
    <PageShell>
      <div className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">
          {t("faq.title") !== "faq.title" ? t("faq.title") : "FAQ"}
        </h1>
        <p className="mt-3 text-muted-foreground">
          {t("faq.blurb") !== "faq.blurb" ? t("faq.blurb") : ""}
        </p>
        <div className="mt-10 space-y-4">
          {items.map((item) => (
            <details key={item.id} className="group rounded-2xl border bg-card px-5 py-4">
              <summary className="cursor-pointer list-none font-semibold marker:content-none">
                {item.question}
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </PageShell>
  );
}
