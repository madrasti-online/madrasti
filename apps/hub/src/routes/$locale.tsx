import { Outlet, createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect } from "react";
import { useLang, type Lang } from "@/lib/i18n";

export const Route = createFileRoute("/$locale")({
  beforeLoad: ({ params }) => {
    const locale = params.locale as string;
    if (locale !== "en" && locale !== "ar") {
      throw notFound();
    }
  },
  component: LocaleLayout,
});

function LocaleLayout() {
  const { locale } = Route.useParams();
  const { setLang, lang } = useLang();

  useEffect(() => {
    if ((locale === "en" || locale === "ar") && lang !== locale) {
      setLang(locale as Lang);
    }
  }, [locale, lang, setLang]);

  return <Outlet />;
}

