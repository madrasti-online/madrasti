import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { LanguageProvider } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { SeoBootstrap } from "@/components/site/SeoBootstrap";
import { applyStoredQuranFont } from "@/lib/quran-font";
import { isPublicLocale, publicLocaleDir } from "@/lib/public-locales";
import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function resolveShellLocale(pathname: string): { lang: string; dir: "ltr" | "rtl" } {
  const seg = pathname.split("/").filter(Boolean)[0];
  if (seg && isPublicLocale(seg)) return { lang: seg, dir: publicLocaleDir(seg) };
  return { lang: "en", dir: "ltr" };
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async () => {
    try {
      const api =
        (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";
      const res = await fetch(`${api}/modules/seo/public`);
      if (!res.ok) return { seo: null as null | Record<string, string | null> };
      const seo = (await res.json()) as {
        gsc_verification?: string | null;
        bing_verification?: string | null;
      };
      return {
        seo: {
          gsc_verification: seo.gsc_verification || null,
          bing_verification: seo.bing_verification || null,
        },
      };
    } catch {
      return { seo: null as null | Record<string, string | null> };
    }
  },
  head: ({ loaderData }) => {
    const meta: Record<string, string>[] = [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Madrasti" },
      { name: "description", content: "The platform for weekend, Quran and community schools." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ];
    const gsc = loaderData?.seo?.gsc_verification;
    const bing = loaderData?.seo?.bing_verification;
    if (gsc) meta.push({ name: "google-site-verification", content: gsc });
    if (bing) meta.push({ name: "msvalidate.01", content: bing });
    return {
      meta,
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Figtree:wght@400;500;600&family=DM+Sans:wght@400;500;600;700&family=Noto+Sans:wght@400;500;600;700&family=Noto+Sans+Arabic:wght@400;500;600;700;800&family=Noto+Kufi+Arabic:wght@400;500;700&family=Noto+Naskh+Arabic:wght@400;500;700&family=Noto+Sans+Bengali:wght@400;500;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap",
        },
        { rel: "icon", href: "/favicon-v5.png?v=5", type: "image/png", sizes: "64x64" },
        { rel: "shortcut icon", href: "/favicon-v5.png?v=5", type: "image/png" },
        { rel: "icon", href: "/favicon.ico?v=5", sizes: "any" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=5", sizes: "180x180" },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  let pathname = "/";
  if (typeof window !== "undefined") {
    pathname = window.location.pathname;
  } else {
    try {
      // Server SSR: set html lang/dir from the first path segment when it is a public locale.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getRequest } = require("@tanstack/react-start/server") as {
        getRequest: () => { url: string };
      };
      pathname = new URL(getRequest().url).pathname;
    } catch {
      pathname = "/";
    }
  }
  const { lang, dir } = resolveShellLocale(pathname);
  return (
    <html lang={lang} dir={dir}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/** Studio / lesson player: toasts on the right-bottom so they never cover top action buttons. */
function AppToaster() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const inStudy = pathname.startsWith("/study");
  return <Toaster position={inStudy ? "bottom-right" : "top-center"} richColors />;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    applyStoredQuranFont();
  }, []);
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (!["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"].includes(event)) return;
      if (event === "SIGNED_OUT") queryClient.removeQueries({ queryKey: ["dashboard-data", "cloud"] });
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    return () => subscription.unsubscribe();
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <SeoBootstrap />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <AppToaster />
      </LanguageProvider>
    </QueryClientProvider>
  );
}
