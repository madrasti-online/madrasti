import { Outlet, createFileRoute, notFound } from "@tanstack/react-router";
import { useLayoutEffect } from "react";
import { PublicI18nProvider } from "@/lib/public-i18n";
import { setPublicLocaleOverride } from "@/lib/i18n";
import {
  PUBLIC_LANG_COOKIE,
  PUBLIC_LANG_STORAGE_KEY,
  isPublicLocale,
  publicLocaleDir,
  type PublicLocale,
} from "@/lib/public-locales";

export const Route = createFileRoute("/$locale")({
  beforeLoad: ({ params }) => {
    const locale = params.locale as string;
    if (!isPublicLocale(locale)) {
      throw notFound();
    }
    return { publicLocale: locale as PublicLocale };
  },
  component: LocaleLayout,
});

function LocaleLayout() {
  const { locale } = Route.useParams();
  const publicLocale = locale as PublicLocale;
  const dir = publicLocaleDir(publicLocale);

  useLayoutEffect(() => {
    setPublicLocaleOverride(publicLocale);
    try {
      window.localStorage.setItem(PUBLIC_LANG_STORAGE_KEY, publicLocale);
      document.cookie = `${PUBLIC_LANG_COOKIE}=${publicLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    } catch {
      /* ignore */
    }
    document.documentElement.lang = publicLocale;
    document.documentElement.dir = dir;
    return () => {
      setPublicLocaleOverride(null);
    };
  }, [publicLocale, dir]);

  return (
    <PublicI18nProvider locale={publicLocale}>
      <Outlet />
    </PublicI18nProvider>
  );
}
