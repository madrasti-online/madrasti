import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import logo from "@/assets/madrasti-logo.png.asset.json";
import { LanguageSelector } from "@/components/site/LanguageSelector";
import { SiteFooter } from "@/components/site/SiteFooter";
import { CookieConsent } from "@/components/site/CookieConsent";
import { ChatwootWidget } from "@/components/site/ChatwootWidget";
import { LocaleLink } from "@/components/site/LocaleLink";
import { useLang } from "@/lib/i18n";

export { LanguageToggle } from "@/components/site/LanguageToggle";

const nav = [
  { path: "/", label: "Home", key: "nav.home" },
  { path: "/schools", label: "Schools", key: "nav.schools" },
  { path: "/classes", label: "Online Classes", key: "nav.classes" },
  { path: "/tutors", label: "Tutors", key: "nav.tutors" },
  { path: "/marketplace", label: "Marketplace", key: "nav.marketplace" },
  { path: "/pricing", label: "Pricing", key: "nav.pricing" },
  { path: "/register/school", label: "For Schools", key: "nav.for_schools" },
  { path: "/register/tutor", label: "For Teachers", key: "nav.for_teachers" },
] as const;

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

  const label = (key: string, fallback: string) => (t(key) !== key ? t(key) : t(fallback) !== fallback ? t(fallback) : fallback);

  return (
    <header className={`fixed inset-x-0 top-0 z-50 border-b bg-background/95 backdrop-blur-xl transition-shadow duration-500 ${scrolled ? "shadow-[var(--shadow-soft)]" : ""}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
        <LocaleLink path="/" className="flex items-center gap-2" aria-label="Madrasti.online">
          <img src={logo.url} alt="مدرستي — Madrasti" className="h-11 w-auto object-contain" width={160} height={44} />
        </LocaleLink>
        <nav className="hidden items-center gap-5 text-sm font-medium text-muted-foreground xl:flex">
          {nav.map((n) => (
            <LocaleLink key={n.path} path={n.path} className="transition-colors hover:text-primary">
              {label(n.key, n.label)}
            </LocaleLink>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSelector />
          <LocaleLink path="/auth" className="hidden text-sm font-semibold text-foreground transition-colors hover:text-primary sm:block">
            {label("nav.sign_in", "Sign In")}
          </LocaleLink>
          <LocaleLink
            path="/auth?mode=register"
            className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
          >
            {label("nav.register", "Register")}
          </LocaleLink>
          <button
            aria-label={label("nav.menu", "Menu")}
            onClick={() => setOpen((o) => !o)}
            className="grid h-10 w-10 place-items-center rounded-full border bg-card xl:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="animate-in slide-in-from-top-2 border-t bg-background px-6 py-4 xl:hidden">
          {nav.map((n) => (
            <LocaleLink key={n.path} path={n.path} onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 font-semibold hover:bg-muted">
              {label(n.key, n.label)}
            </LocaleLink>
          ))}
          <LocaleLink path="/auth" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-3 font-semibold hover:bg-muted">
            {label("nav.sign_in", "Sign In")}
          </LocaleLink>
        </nav>
      )}
    </header>
  );
}

export function PageShell({
  children,
  immersive = false,
}: {
  children: React.ReactNode;
  /** Full-bleed pages (e.g. blog article): hero can sit under the fixed header. */
  immersive?: boolean;
}) {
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
      <main className={immersive ? "" : "pt-20"}>{children}</main>
      <SiteFooter />
      <CookieConsent />
      <ChatwootWidget />
    </div>
  );
}
