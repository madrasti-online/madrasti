import { createFileRoute, Link, Outlet, redirect, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, ExternalLink, Home, LogOut, Menu, School, Upload, X } from "lucide-react";
import { clearDemoUser, roleLabel, type Role } from "@/lib/demo-accounts";
import { getDashboardUser, signOutLocal, switchDashboardRole, type DashboardUser } from "@/lib/dashboard-session";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { dashboards } from "@/data/dashboards";
import { DIcon } from "@/components/dash/DashPage";
import { BrandLogo } from "@/components/BrandLogo";
import { API_BASE, mediaUrl } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { STORAGE_KEY, useLang } from "@/lib/i18n";
import { filterStudentPages, useStudentMenuAccess } from "@/lib/student-menu";

type DashNotification = {
  id: number;
  title: string;
  body?: string | null;
  kind?: string | null;
  read?: boolean;
  created_at?: string | null;
};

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
  const ctx = Route.useRouteContext();
  const [user, setUser] = useState<DashboardUser>(ctx.user);
  const params = useParams({ strict: false }) as { page?: string };
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setUser(ctx.user);
  }, [ctx.user]);

  const switchRole = (next: Role) => {
    const updated = switchDashboardRole(user, next);
    if (!updated) return;
    setUser(updated);
    const first = dashboards[next]?.[0]?.id || "dashboard";
    void navigate({ to: "/dashboard/$page", params: { page: first }, search: {} });
    // Soft reload route context for page components that read Route.useRouteContext().
    window.location.assign(`/dashboard/${first}`);
  };
  const [schoolPreview, setSchoolPreview] = useState<{ slug: string; name: string } | null>(null);
  const [schoolGate, setSchoolGate] = useState<{
    approval_status: string;
    approval_note?: string | null;
    is_listed: boolean;
    published_at?: string | null;
    can_publish: boolean;
    can_unpublish: boolean;
  } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [safeguardingReady, setSafeguardingReady] = useState<boolean | null>(null);
  const [hrFinance, setHrFinance] = useState<{ open: boolean; export_only: boolean; mode: string } | null>(null);
  const HR_PAGES = new Set(["hr", "expenses", "teacherPay", "leave", "accounting", "reports", "hrSettings"]);
  const PROFILE_PAGES = new Set(["dashboard", "home", "settings", "registration", "account", "theme", "reportSafety", "availability"]);
  const FREE_PAGES = new Set(["dashboard", "home", "settings", "registration", "account", "theme", "announcements", "enquiries", "modules", "reportSafety", "availability"]);
  const approvalStatus = schoolGate?.approval_status || "approved";
  const profileOpen = Boolean(params.page && PROFILE_PAGES.has(params.page));
  const [moduleGate, setModuleGate] = useState<{
    free_pages: string[];
    page_module: Record<string, string>;
    open_modules: string[];
    modules: { code: string; name: string; description: string; price_gbp: number }[];
  } | null>(null);
  const [tutorSlug, setTutorSlug] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<DashNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const { t, setLang } = useLang();
  const menuAccessQ = useStudentMenuAccess(user.role === "student", user.id);
  const allPages = dashboards[user.role];
  const pages =
    user.role === "student" ? filterStudentPages(allPages, menuAccessQ.data, menuAccessQ.isError) : allPages;
  const groups = [...new Set(pages.map((p) => p.group))];
  const isSchoolRole =
    user.role === "school" ||
    user.role === "school_manager" ||
    user.role === "school_accountant" ||
    user.role === "school_teacher" ||
    user.role === "school_assistant";
  const pageModule = params.page ? moduleGate?.page_module[params.page] : undefined;
  const lockedModule =
    isSchoolRole && approvalStatus === "approved" && pageModule && moduleGate && !moduleGate.open_modules.includes(pageModule)
      ? moduleGate.modules.find((row) => row.code === pageModule) || null
      : null;
  const unreadN = notifications.filter((n) => !n.read).length;

  const loadNotifications = async () => {
    const token = getAccessToken();
    if (!token) return;
    const res = await fetch(`${API_BASE}/modules/learning/notifications?limit=20`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const data = (await res.json()) as DashNotification[];
    setNotifications(Array.isArray(data) ? data : []);
  };

  const markNotifRead = async (id: number) => {
    const token = getAccessToken();
    if (!token) return;
    await fetch(`${API_BASE}/modules/learning/notifications/${id}/read`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllRead = async () => {
    const token = getAccessToken();
    if (!token) return;
    await fetch(`${API_BASE}/modules/learning/notifications/read-all`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const openNotification = async (n: DashNotification) => {
    if (!n.read) void markNotifRead(n.id);
    setNotifOpen(false);
    const kind = String(n.kind || "");
    if (user.role === "admin" && kind.startsWith("tutor_payout")) {
      void navigate({ to: "/dashboard/$page", params: { page: "cashouts" } });
      return;
    }
    if (user.role === "tutor" && kind.startsWith("tutor_payout")) {
      void navigate({ to: "/dashboard/$page", params: { page: "profit" } });
      return;
    }
    if (kind === "leave_decision" || kind === "leave_request") {
      void navigate({ to: "/dashboard/$page", params: { page: "leave" } });
      return;
    }
    const pageByKind: Record<string, string> = {
      homework: user.role === "student" || user.role === "parent" ? "homework" : "ilMonitor",
      tutor_assignment: "tutorWork",
      progress: user.role === "school_teacher" ? "progressNotes" : "grades",
      report_card: "grades",
      school_message: "messages",
      message: "messages",
      live_class_started: "live",
      class_emergency: "live",
      class_cancelled: "live",
      fee_invoice: user.role === "parent" ? "payments" : "finance",
      meeting_confirm: user.role === "parent" ? "live" : "availability",
      assessment_scheduled: user.role === "tutor" ? "students" : "live",
      booking_approved: user.role === "parent" ? "live" : "bookings",
      booking_payment: user.role === "parent" ? "payments" : "bookings",
      booking_request: user.role === "tutor" ? "bookings" : "live",
      safeguarding: user.role === "school" || user.role === "school_manager" ? "safeguarding" : "reportSafety",
    };
    const page = pageByKind[kind];
    if (page && dashboards[user.role]?.some((p) => p.id === page)) {
      void navigate({ to: "/dashboard/$page", params: { page }, search: {} });
      return;
    }
    // Fallbacks when the preferred page is not on this shell's menu.
    if (kind === "homework" && user.role === "student") {
      void navigate({ to: "/study/homework" });
    }
  };

  useEffect(() => {
    void loadNotifications().catch(() => undefined);
    const t = window.setInterval(() => {
      void loadNotifications().catch(() => undefined);
    }, 45000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;
    const headers: HeadersInit = { Authorization: `Bearer ${token}` };
    void fetch(`${API_BASE}/modules/ops/account`, { headers })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { avatar_url?: string | null; preferred_language?: string | null };
        setAvatarUrl(mediaUrl(data.avatar_url || null));
        // Profile language applies on a new device / browser (no choice saved here yet).
        const pref = data.preferred_language;
        if ((pref === "ar" || pref === "en") && !window.localStorage.getItem(STORAGE_KEY)) setLang(pref);
      })
      .catch(() => undefined);
    if (isSchoolRole) {
      void fetch(`${API_BASE}/modules/ops/school/management`, { headers })
        .then(async (res) => {
          if (!res.ok) return;
          const data = (await res.json()) as {
            slug?: string;
            name?: string;
            open?: boolean;
            safeguarding_ready?: boolean;
            approval_status?: string;
            approval_note?: string | null;
            is_listed?: boolean;
            published_at?: string | null;
            can_publish?: boolean;
            can_unpublish?: boolean;
          };
          if (data.slug && data.is_listed) setSchoolPreview({ slug: data.slug, name: data.name || "School" });
          else setSchoolPreview(null);
          setSchoolGate({
            approval_status: data.approval_status || "approved",
            approval_note: data.approval_note ?? null,
            is_listed: Boolean(data.is_listed),
            published_at: data.published_at ?? null,
            can_publish: Boolean(data.can_publish),
            can_unpublish: Boolean(data.can_unpublish),
          });
          if (typeof data.safeguarding_ready === "boolean") setSafeguardingReady(data.safeguarding_ready);
        })
        .catch(() => undefined);
      void fetch(`${API_BASE}/modules/ops/school/modules`, { headers })
        .then(async (res) => {
          if (!res.ok) return;
          setModuleGate((await res.json()) as typeof moduleGate);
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
          const data = (await res.json()) as { slug?: string; photo_url?: string | null };
          if (data.slug) setTutorSlug(data.slug);
          const photo = mediaUrl(data.photo_url || null);
          if (photo) setAvatarUrl(photo);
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
          <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider opacity-60">{t(g)}</div>
          {pages.filter((p) => p.group === g).map((p) => {
            const active = params.page === p.id;
            return (
              <div key={p.id} className={`group flex items-center rounded-lg ${active ? "bg-card text-primary shadow-[var(--shadow-soft)]" : "hover:bg-card/10"}`}>
                <Link to="/dashboard/$page" params={{ page: p.id }} search={{}} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-sm font-medium">
                  <DIcon name={p.icon} className="h-4 w-4 shrink-0" /><span>{t(p.label)}</span>
                  {isSchoolRole && moduleGate?.page_module[p.id] && !moduleGate.open_modules.includes(moduleGate.page_module[p.id] || "") ? (
                    <DIcon name="Lock" className="ms-auto h-3.5 w-3.5 opacity-60" />
                  ) : isSchoolRole && HR_PAGES.has(p.id) && hrFinance && !hrFinance.open && !hrFinance.export_only ? (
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
        <span className="rounded-full bg-glow/20 px-2.5 py-1 text-xs font-bold">{t(roleLabel[user.role])}</span>
      </div>
      {(user.availableRoles || []).length > 1 ? (
        <div className="px-4 pb-3">
          <label className="block text-[11px] font-bold uppercase tracking-wider opacity-60">{t("Switch role")}</label>
          <select
            className="mt-1 w-full rounded-md border border-card/20 bg-card/10 px-2 py-1.5 text-sm"
            value={user.role}
            onChange={(e) => switchRole(e.target.value as Role)}
          >
            {(user.availableRoles || []).map((r) => (
              <option key={r} value={r}>
                {t(roleLabel[r])}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {nav}
      <div className="border-t border-card/10 p-4">
        <div className="flex items-center gap-3">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover bg-primary" />
          ) : (
            <div className="grid h-10 w-10 place-items-center rounded-full bg-primary font-bold text-primary-foreground">{user.initials}</div>
          )}
          <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{user.name}</div><div className="truncate text-xs opacity-60">{user.org}</div></div>
            <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label={t("Sign out")}><LogOut /></Button>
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
          <button aria-label={t("Close menu")} className="flex-1 bg-foreground/40" onClick={() => setOpen(false)}><X className="m-4 h-6 w-6 text-background" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b bg-card px-4 py-3 md:px-8">
          <button className="lg:hidden" aria-label={t("Open menu")} onClick={() => setOpen(true)}><Menu className="h-6 w-6" /></button>
          <div className="text-sm text-muted-foreground">{t("Welcome back,")} <span className="font-semibold text-foreground">{user.name.split(" ")[0] === "Ustadh" || user.name.split(" ")[0] === "Sr." ? user.name : user.name.split(" ")[0]}</span></div>
          <div className="ms-auto flex items-center gap-2">
            {user.role === "school" && schoolGate?.can_unpublish ? (
              <Button
                size="sm"
                variant="outline"
                disabled={publishing}
                onClick={() => {
                  const token = getAccessToken();
                  if (!token) return;
                  setPublishing(true);
                  void fetch(`${API_BASE}/modules/ops/school/unpublish`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                  })
                    .then(async (res) => {
                      const data = (await res.json().catch(() => ({}))) as { detail?: string };
                      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Unpublish failed");
                      setSchoolGate((prev) =>
                        prev
                          ? { ...prev, is_listed: false, can_publish: prev.approval_status === "approved", can_unpublish: false }
                          : prev,
                      );
                      setSchoolPreview(null);
                    })
                    .catch((err: unknown) => {
                      window.alert(err instanceof Error ? err.message : "Unpublish failed");
                    })
                    .finally(() => setPublishing(false));
                }}
              >
                {publishing ? t("Unpublishing…") : t("Unpublish")}
              </Button>
            ) : null}
            {user.role === "school" && schoolGate?.can_publish ? (
              <Button
                size="sm"
                disabled={publishing}
                onClick={() => {
                  const token = getAccessToken();
                  if (!token) return;
                  setPublishing(true);
                  void fetch(`${API_BASE}/modules/ops/school/publish`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                  })
                    .then(async (res) => {
                      const data = (await res.json().catch(() => ({}))) as { detail?: string; slug?: string };
                      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Publish failed");
                      setSchoolGate((prev) => (prev ? { ...prev, is_listed: true, can_publish: false, published_at: new Date().toISOString() } : prev));
                      if (data.slug) setSchoolPreview({ slug: data.slug, name: "School" });
                    })
                    .catch((err: unknown) => {
                      window.alert(err instanceof Error ? err.message : "Publish failed");
                    })
                    .finally(() => setPublishing(false));
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                {publishing ? t("Publishing…") : t("Publish")}
              </Button>
            ) : null}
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
                <span className="hidden sm:inline">{t("School page")}</span>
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
                <span className="hidden sm:inline">{t("Public profile")}</span>
              </Link>
            ) : null}
            <Link to="/" className="rounded-full border p-2 hover:border-primary" aria-label={t("Home")}><Home className="h-4 w-4" /></Link>
            <Popover open={notifOpen} onOpenChange={setNotifOpen}>
              <PopoverTrigger asChild>
                <button className="relative rounded-full border p-2 hover:border-primary" aria-label={t("Notifications")}>
                  <Bell className="h-4 w-4" />
                  {unreadN > 0 ? (
                    <span className="absolute -end-1 -top-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground">
                      {unreadN > 9 ? "9+" : unreadN}
                    </span>
                  ) : null}
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between border-b px-3 py-2">
                  <div className="text-sm font-semibold">{t("Notifications")}</div>
                  {unreadN > 0 ? (
                    <button type="button" className="text-xs text-primary hover:underline" onClick={() => void markAllRead()}>
                      {t("Mark all read")}
                    </button>
                  ) : null}
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`block w-full border-b px-3 py-2.5 text-start last:border-0 hover:bg-muted/50 ${n.read ? "" : "bg-primary/5"}`}
                      onClick={() => void openNotification(n)}
                    >
                      <div className="text-sm font-medium">{n.title}</div>
                      {n.body ? <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.body}</div> : null}
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {n.created_at ? new Date(n.created_at).toLocaleString() : ""}
                      </div>
                    </button>
                  ))}
                  {!notifications.length && (
                    <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t("No notifications yet.")}</p>
                  )}
                </div>
                {user.role === "admin" ? (
                  <div className="border-t p-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        setNotifOpen(false);
                        void navigate({ to: "/dashboard/$page", params: { page: "cashouts" } });
                      }}
                    >
                      Open cashouts
                    </Button>
                  </div>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          {isSchoolRole && HR_PAGES.has(params.page || "") && hrFinance && hrFinance.mode === "locked" ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <h1 className="text-2xl font-bold">{t("HR & Finance is locked")}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("Subscribe to the annual HR & Finance module to open staff, fees, expenses, teacher pay, and reports for this school.")}
              </p>
            </section>
          ) : isSchoolRole && schoolGate && approvalStatus !== "approved" && !profileOpen ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <h1 className="text-2xl font-bold">{approvalStatus === "pending" ? t("Waiting for approval") : t("Complete your school profile")}</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {approvalStatus === "pending"
                  ? t("Your school profile is with the admin. Classes and lessons open after approval. Publishing stays with you after that.")
                  : t("Update the school images, description, and details, then submit the profile for approval.")}
              </p>
              {schoolGate.approval_note ? <p className="mt-2 text-sm">{schoolGate.approval_note}</p> : null}
              <Button className="mt-4" onClick={() => void navigate({ to: "/dashboard/$page", params: { page: "settings" }, search: {} })}>
                {t("Open school profile")}
              </Button>
            </section>
          ) : isSchoolRole && approvalStatus === "approved" && params.page && !FREE_PAGES.has(params.page) && !moduleGate ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <p className="text-sm text-muted-foreground">{t("Loading modules…")}</p>
            </section>
          ) : lockedModule ? (
            <section className="mx-auto max-w-lg rounded-2xl border bg-card p-6">
              <h1 className="text-2xl font-bold">{lockedModule.name} {t("is closed")}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{lockedModule.description}</p>
              <p className="mt-3 text-sm font-medium">£{Number(lockedModule.price_gbp).toFixed(2)} {t("/ month")}</p>
              <Button className="mt-4" onClick={() => void navigate({ to: "/dashboard/$page", params: { page: "modules" }, search: {} })}>
                {t("Open Modules")}
              </Button>
            </section>
          ) : (
            <>
              {isSchoolRole && user.role === "school" && moduleGate?.open_modules.includes("safeguarding") && safeguardingReady === false ? (
                <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
                  {t("Appoint a Designated Safeguarding Lead under Safeguarding. Reporting stays available.")}
                </div>
              ) : null}
              {isSchoolRole && HR_PAGES.has(params.page || "") && hrFinance?.export_only ? (
                <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm">
                  {t("HR & Finance expired — export-only until you renew.")}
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
