import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  PUBLIC_LOCALES,
  PUBLIC_LOCALE_META,
  PUBLIC_LANG_COOKIE,
  PUBLIC_LANG_STORAGE_KEY,
  stripLocalePrefix,
  withPublicLocale,
  type PublicLocale,
} from "@/lib/public-locales";
import { usePublicI18n } from "@/lib/public-i18n";
import { useLang } from "@/lib/i18n";
import { LanguageFlag } from "@/components/site/LanguageFlag";

function persistPublicLocale(locale: PublicLocale) {
  try {
    window.localStorage.setItem(PUBLIC_LANG_STORAGE_KEY, locale);
    document.cookie = `${PUBLIC_LANG_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    /* ignore */
  }
}

export function LanguageSelector({ className = "" }: { className?: string }) {
  const { locale, t } = usePublicI18n();
  const { t: portalT } = useLang();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  const label = PUBLIC_LOCALE_META[locale]?.nativeName ?? locale;

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [...PUBLIC_LOCALES];
    return PUBLIC_LOCALES.filter((code) => {
      const meta = PUBLIC_LOCALE_META[code];
      return (
        code.includes(needle) ||
        meta.nativeName.toLowerCase().includes(needle) ||
        meta.englishName.toLowerCase().includes(needle)
      );
    });
  }, [q]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const choose = (next: PublicLocale) => {
    persistPublicLocale(next);
    setOpen(false);
    setQ("");
    const rest = stripLocalePrefix(pathname);
    void navigate({ href: withPublicLocale(next, rest) });
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("lang.choose") !== "lang.choose" ? t("lang.choose") : portalT("Language") || "Language"}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary hover:text-primary"
      >
        <LanguageFlag locale={locale} size={18} />
        <span className="max-w-[7rem] truncate">{label}</span>
      </button>
      {open && (
        <div
          role="listbox"
          className="absolute end-0 z-[60] mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border bg-background shadow-[var(--shadow-soft)]"
        >
          <div className="flex items-center gap-2 border-b px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("lang.search") !== "lang.search" ? t("lang.search") : "Search languages"}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul className="max-h-72 overflow-y-auto py-1">
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                {t("lang.no_match") !== "lang.no_match" ? t("lang.no_match") : "No matches"}
              </li>
            )}
            {filtered.map((code) => {
              const meta = PUBLIC_LOCALE_META[code];
              const active = code === locale;
              return (
                <li key={code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => choose(code)}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-start text-sm hover:bg-muted ${active ? "bg-primary/10 font-semibold text-primary" : ""}`}
                  >
                    <LanguageFlag locale={code} size={22} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{meta.nativeName}</span>
                      <span className="block truncate text-xs text-muted-foreground">{meta.englishName}</span>
                    </span>
                    {active && <Check className="h-4 w-4 shrink-0" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
