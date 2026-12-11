import { useLang } from "@/lib/i18n";

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <button
      type="button"
      aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
      onClick={() => setLang(lang === "ar" ? "en" : "ar")}
      className={`rounded-full border bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary hover:text-primary ${className}`}
    >
      {lang === "ar" ? "EN" : "عربي"}
    </button>
  );
}
