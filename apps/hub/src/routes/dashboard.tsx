import { createFileRoute, Link, Outlet, redirect, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, ExternalLink, Home, LogOut, Menu, School, X } from "lucide-react";
import { clearDemoUser, roleLabel } from "@/lib/demo-accounts";
import { getDashboardUser, signOutLocal } from "@/lib/dashboard-session";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { dashboards } from "@/data/dashboards";
import { DIcon } from "@/components/dash/DashPage";
import { BrandLogo } from "@/components/BrandLogo";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

export const Route = createFileRoute("/dashboard")({
  ssr: false,
  beforeLoad: async () => {
    const user = await getDashboardUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  head: () => ({ meta: [{ title: "Your dashboard — Madrasti" }, { name: "description", content: "Manage Madrasti teaching, classes and account preferences." }, { property: "og:title", content: "Your dashboard — Madrasti" }, { property: "og:description", content: "Your school, teaching and account workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: DashLayout,
});

function DashLayout() {
  const { user } = Route.useRouteContext();
  const params = useParams({ strict: false }) as { page?: string };
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [schoolPreview, setSchoolPreview] = useState<{ slug: string; name: string } | null>(null);
  const [managementOpen, setManagementOpen] = useState<boolean | null>(null);
  const [hrFinance, setHrFinance] = useState<{ open: boolean; export_only: boolean; mode: string } | null>(null);
  const HR_PAGES = new Set(["hr", "finance", "expenses", "teacherPay", "leave", "accounting", "reports", "hrSettings"]);
  const [tutorSlug, setTutorSlug] = useState<string | null>(null);
  const pages = dashboards[user.role];
  const groups = [...new Set(pages.map((p) => p.group))];
  const isSchoolRole = user.role === "school" || user.role === "school_teacher" || user.role === "school_assistant";

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const headers: HeadersInit = { Authorization: `Bearer ${token}` };
    if (isSchoolRole) {
      void fetch(`${API_BASE}/modules/ops/school/management`, { headers })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { slug?: string; name?: string; open?: boolean };
          if (data.slug) setSchoolPreview({ slug: data.slug, name: data.name || "School" });
          setManagementOpen(Boolean(data.open));
        })
        .catch(() => undefined);
      void fetch(`${API_BASE}/modules/hr_finance/status`, { headers })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { open?: boolean; export_only?: boolean; mode?: string };
          setHrFinance({
            open: Boolean(data.open),
            export_only: Boolean(data.export_only),
            mode: data.mode || "locked",
          });
        })
        .catch(() => undefined);
      return;
    }
    if (user.role === "tutor") {
      void fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as { slug?: string };
          if (data.slug) setTutorSlug(data.slug);
        })
        .catch(() => undefined);
    }
  }, [isSchoolRole, user.role]);

  const signOut = async () => {
    clearDemoUser();
    signOutLocal();
    if (user.mode === "cloud") {
      try {
        await supabase.auth.signOut();
      } catch {
        /* optional */
      }
    }
    void navigate({ to: "/auth", replace: true });
  };

  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
      {groups.map((g) => (
        <div key={g}>
          <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider opacity-60">{g}</div>
          {pages.filter((p) => p.group === g).map((p) => {
            const active = params.page === p.id;
            return (
              <div key={p.id} className={`group flex items-center rounded-lg ${active ? "bg-card text-primary shadow-[var(--shadow-soft)]" : "hover:bg-card/10"}`}>
                <Link to="/dashboard/$page" params={{ page: p.id }} search={{}} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-sm font-medium">
                  <DIcon name={p.icon} className="h-4 w-4 shrink-0" /><span>{p.label}</span>
                  {isSchoolRole && HR_PAGES.has(p.id) && hrFinance && !hrFinance.open && !hrFinance.export_only ? (
                    <DIcon name="Lock" className="ms-auto h-3.5 w-3.5 opacity-60" />
                  ) : null}
                </Link>
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-deep text-deep-foreground">
      <div className="flex items-center gap-3 p-5">
        <BrandLogo onDark className="h-10 w-auto object-contain" />
        <span className="rounded-full bg-glow/20 px-2.5 py-1 text-xs font-bold">{roleLabel[user.role]}</span>
      </div>
      {nav}
      <div className="border-t border-card/10 p-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-full bg-primary font-bold text-primary-foreground">{user.initials}</div>
          <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{user.name}</div><div className="truncate text-xs opacity-60">{user.org}</div></div>
            <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Sign out"><LogOut /></Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-muted/40">
      <aside className="hidden w-64 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 animate-in slide-in-from-left duration-300">{sidebar}</div>
          <button aria-label="Close menu" className="flex-1 bg-foreground/40" onClick={() => setOpen(false)}><X className="m-4 h-6 w-6 text-background" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b bg-card px-4 py-3 md:px-8">
          <button className="lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="h-6 w-6" /></button>
          <div className="text-sm text-muted-foreground">Welcome back, <span className="font-semibold text-foreground">{user.name.split(" ")[0] === "Ustadh" || user.name.split(" ")[0] === "Sr." ? user.name : user.name.split(" ")[0]}</span></div>
          <div className="ms-auto flex items-center gap-2">
            {schoolPreview ? (
              <Link
                to="/schools/$slug"
                params={{ slug: schoolPreview.slug }}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-primary"
                aria-label="Open school preview"
                title={`Open ${schoolPreview.name} public page`}
              >
                <School className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">School page</span>
                <ExternalLink className="h-3 w-3 opacity-60" />
              </Link>
            ) : null}
            {tutorSlug ? (
              <Link
                to="/tutors/$slug"
                params={{ slug: tutorSlug }}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-primary"
                aria-label="Open tutor preview"
                title="Open public tutor page"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Public profile</span>
              </Link>
            ) : null}
            <Link to="/" className="rounded-full border p-2 hover:border-primary" aria-label="Home"><Home className="h-4 w-4" /></Link>
            <button className="relative rounded-full border p-2 hover:border-primary" aria-label="Notifications"><Bell className="h-4 w-4" /><span className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" /></button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          {isSchoolRole && HR_PAGES.has(params.page || "") && hrFinance && hrFinance.mode === "locked" ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <h1 className="text-2xl font-bold">HR & Finance is locked</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Subscribe to the annual HR & Finance module to open staff, fees, expenses, teacher pay, and reports for this school.
              </p>
            </section>
          ) : isSchoolRole && managementOpen === false && params.page !== "safeguarding" && !HR_PAGES.has(params.page || "") ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <h1 className="text-2xl font-bold">Management is locked</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                This school needs an active Management subscription. The public listing stays up, and parents can install the app, but they cannot connect until the school subscribes.
              </p>
            </section>
          ) : (
            <>
              {isSchoolRole && HR_PAGES.has(params.page || "") && hrFinance?.export_only ? (
                <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
                  HR & Finance expired — export-only until you renew.
                </div>
              ) : null}
              <Outlet />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
