import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { useLang } from "@/lib/i18n";

const nav = [
  { to: "/", label: "Home" },
  { to: "/schools", label: "Schools" },
  { to: "/classes", label: "Online Classes" },
  { to: "/tutors", label: "Tutors" },
  { to: "/marketplace", label: "Marketplace" },
  { to: "/register/school", label: "For Schools" },
  { to: "/register/tutor", label: "For Teachers" },
] as const;

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <button
      aria-label={lang === "ar" ? "Switch to English" : "التبديل إلى العربية"}
      onClick={() => setLang(lang === "ar" ? "en" : "ar")}
      className={`rounded-full border bg-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:border-primary hover:text-primary ${className}`}
    >
      {lang === "ar" ? "EN" : "عربي"}
    </button>
  );
}

export function SiteHeader() {
  const { t } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 20);
    on();
    window.addEventListener("scroll", on);
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur-xl transition-shadow duration-500 ${scrolled ? "shadow-[var(--shadow-soft)]" : ""}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
        <Link to="/" className="flex items-center gap-2" aria-label="Madrasti.online">
          <img src={logo.url} alt="مدرستي — Madrasti" className="h-11 w-auto object-contain" width={160} height={44} />
        </Link>
        <nav className="hidden items-center gap-5 text-sm font-medium text-muted-foreground xl:flex">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/" }} activeProps={{ className: "text-primary font-semibold" }} className="transition-colors hover:text-primary">
              {t(n.label)}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <Link to="/auth" className="hidden text-sm font-semibold text-foreground transition-colors hover:text-primary sm:block">{t("Sign In")}</Link>
          <Link to="/auth" search={{ mode: "register" }} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">{t("Register")}</Link>
          <button aria-label={t("Menu")} onClick={() => setOpen((o) => !o)} className="grid h-10 w-10 place-items-center rounded-full border bg-card xl:hidden">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="animate-in slide-in-from-top-2 border-t bg-background px-6 py-4 xl:hidden">
          {nav.map((n) => (
            <Link key={n.to} to={n.to} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 font-semibold hover:bg-muted">
              {t(n.label)}
            </Link>
          ))}
          <Link to="/auth" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 font-semibold hover:bg-muted">{t("Sign In")}</Link>
        </nav>
      )}
    </header>
  );
}

export function PageShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const root = document.querySelector("main");
    const observe = () => {
      const els = document.querySelectorAll(".reveal:not(.in)");
      const io = new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("in");
              io.unobserve(e.target);
            }
          }),
        { threshold: 0.05, rootMargin: "80px" },
      );
      els.forEach((el) => io.observe(el));
      return io;
    };
    let io = observe();
    const mo = new MutationObserver(() => {
      io.disconnect();
      io = observe();
    });
    if (root) mo.observe(root, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
    };
  }, []);
  return (
    <div className="min-h-screen overflow-x-hidden">
      <SiteHeader />
      <main className="pt-20">{children}</main>
      <footer className="mt-20 border-t py-8 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} Madrasti.online</footer>
    </div>
  );
}
