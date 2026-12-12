import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Activity,
  Bot,
  FileSearch,
  Globe2,
  KeyRound,
  LayoutDashboard,
  LineChart,
  Link2,
  PlugZap,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Swords,
  Target,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Section =
  | "overview"
  | "live"
  | "performance"
  | "keywords"
  | "competitors"
  | "pages"
  | "audit"
  | "sitemaps"
  | "ai"
  | "integrations"
  | "activity";

const SECTIONS: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "SEO Overview", icon: LayoutDashboard },
  { id: "live", label: "Live Indexing", icon: PlugZap },
  { id: "performance", label: "Search Performance", icon: LineChart },
  { id: "keywords", label: "Keywords & Rankings", icon: Target },
  { id: "competitors", label: "Competitor Research", icon: Swords },
  { id: "pages", label: "Pages & Metadata", icon: FileSearch },
  { id: "audit", label: "Technical SEO Audit", icon: ShieldAlert },
  { id: "sitemaps", label: "Sitemaps & Redirects", icon: Link2 },
  { id: "ai", label: "AI SEO Recommendations", icon: Bot },
  { id: "integrations", label: "Integrations & Settings", icon: KeyRound },
  { id: "activity", label: "Activity & API Costs", icon: Activity },
];

type LocaleRow = {
  code: string;
  nativeName: string;
  englishName: string;
  dir: string;
  enabled: boolean;
  priority: boolean;
};

type SeoAdmin = {
  site_name: string;
  default_meta_title?: string | null;
  default_meta_description?: string | null;
  default_og_image?: string | null;
  ga4_measurement_id?: string | null;
  meta_pixel_id?: string | null;
  tiktok_pixel_id?: string | null;
  gsc_verification?: string | null;
  bing_verification?: string | null;
  indexnow_key?: string | null;
  robots_txt?: string | null;
  sitemap_url?: string;
  robots_url?: string;
  indexnow_key_file?: string;
  hub_public_url?: string;
  locales?: {
    enabled: string[];
    default: string;
    x_default: string;
    priority: string[];
    all: LocaleRow[];
    catalog_note?: string;
  };
  integrations?: Record<string, unknown>;
  schedule?: Record<string, string>;
  connections?: Record<string, { status: string; label: string; setup?: string; [k: string]: unknown }>;
};

function authHeaders(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

async function seoGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}/modules/seo${path}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}

function StatusPill({ status, label }: { status?: string; label?: string }) {
  const s = (status || "").toLowerCase();
  const tone =
    s === "connected"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : s === "not_connected" || s === "setup_required"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${tone}`}>
      {label || status || "Unknown"}
    </span>
  );
}

function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {actions}
      </div>
      {children}
    </div>
  );
}

function EmptyConnected({ label, setup }: { label: string; setup?: string }) {
  return (
    <div className="rounded-xl border border-dashed bg-muted/30 p-6 text-sm">
      <div className="font-medium">{label}</div>
      {setup ? <p className="mt-2 text-muted-foreground">{setup}</p> : null}
    </div>
  );
}

export function AdminSeo() {
  const [section, setSection] = useState<Section>("overview");
  const [guideOpen, setGuideOpen] = useState(false);
  const [form, setForm] = useState<SeoAdmin | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [urlStatus, setUrlStatus] = useState<Record<string, unknown>[]>([]);
  const [audit, setAudit] = useState<Record<string, unknown> | null>(null);
  const [performance, setPerformance] = useState<Record<string, unknown> | null>(null);
  const [keywords, setKeywords] = useState<Record<string, unknown> | null>(null);
  const [competitors, setCompetitors] = useState<Record<string, unknown> | null>(null);
  const [recs, setRecs] = useState<Record<string, unknown> | null>(null);
  const [activity, setActivity] = useState<Record<string, unknown>[]>([]);
  const [pagesMeta, setPagesMeta] = useState<Record<string, unknown> | null>(null);
  const [inspectUrl, setInspectUrl] = useState("");
  const [inspectResult, setInspectResult] = useState<Record<string, unknown> | null>(null);

  const loadAdmin = async () => {
    const data = await seoGet<SeoAdmin>("/admin");
    setForm(data);
  };

  const loadOverview = async () => {
    setOverview(await seoGet("/admin/overview"));
  };

  useEffect(() => {
    void loadAdmin().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  useEffect(() => {
    const run = async () => {
      try {
        if (section === "overview") await loadOverview();
        if (section === "live") {
          const h = await seoGet<{ items: Record<string, unknown>[] }>("/admin/indexnow/history");
          setHistory(h.items || []);
          const u = await seoGet<{ items: Record<string, unknown>[] }>("/admin/url-status");
          setUrlStatus(u.items || []);
        }
        if (section === "performance") setPerformance(await seoGet("/admin/performance"));
        if (section === "keywords") setKeywords(await seoGet("/admin/keywords"));
        if (section === "competitors") setCompetitors(await seoGet("/admin/competitors"));
        if (section === "pages") setPagesMeta(await seoGet("/admin/pages"));
        if (section === "ai") setRecs(await seoGet("/admin/recommendations"));
        if (section === "activity") {
          const a = await seoGet<{ items: Record<string, unknown>[] }>("/admin/activity");
          setActivity(a.items || []);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Load failed");
      }
    };
    void run();
  }, [section]);

  const save = async (patch?: Partial<SeoAdmin> & { locales?: unknown; integrations?: unknown; schedule?: unknown }) => {
    if (!form) return;
    setBusy(true);
    try {
      const body = {
        site_name: form.site_name,
        default_meta_title: form.default_meta_title,
        default_meta_description: form.default_meta_description,
        default_og_image: form.default_og_image,
        ga4_measurement_id: form.ga4_measurement_id,
        meta_pixel_id: form.meta_pixel_id,
        tiktok_pixel_id: form.tiktok_pixel_id,
        gsc_verification: form.gsc_verification,
        bing_verification: form.bing_verification,
        indexnow_key: form.indexnow_key,
        robots_txt: form.robots_txt,
        locales: form.locales
          ? {
              enabled: form.locales.enabled,
              default: form.locales.default,
              x_default: form.locales.x_default,
              priority: form.locales.priority,
            }
          : undefined,
        integrations: form.integrations,
        schedule: form.schedule,
        ...patch,
      };
      const res = await fetch(`${API_BASE}/modules/seo/admin`, {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      setForm(data);
      toast.success("SEO settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const pingIndexNow = async () => {
    try {
      const res = await fetch(`${API_BASE}/modules/seo/admin/indexnow`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ include_sitemap_urls: true, urls: [], trigger: "manual" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `IndexNow failed (${res.status})`);
      if (data.ok) toast.success(data.detail || `Submitted ${data.url_count} URLs`);
      else toast.error(data.detail || "IndexNow failed");
      const h = await seoGet<{ items: Record<string, unknown>[] }>("/admin/indexnow/history");
      setHistory(h.items || []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "IndexNow failed");
    }
  };

  const runAudit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/seo/admin/audit/run`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Audit failed");
      setAudit(data);
      toast.success(`Audit complete — ${data.issue_count ?? 0} issues`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Audit failed");
    } finally {
      setBusy(false);
    }
  };

  const inspect = async () => {
    try {
      const res = await fetch(`${API_BASE}/modules/seo/admin/url-inspect`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ url: inspectUrl }),
      });
      const data = await res.json();
      setInspectResult(data);
      if (!data.ok) toast.message(data.detail || "Setup required");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Inspect failed");
    }
  };

  const toggleLocale = (code: string, enabled: boolean) => {
    if (!form?.locales) return;
    const enabledSet = new Set(form.locales.enabled);
    if (enabled) enabledSet.add(code);
    else {
      if (code === form.locales.default || code === form.locales.x_default) {
        toast.error("Cannot disable default or x-default locale");
        return;
      }
      enabledSet.delete(code);
    }
    const enabledList = form.locales.all.map((r) => r.code).filter((c) => enabledSet.has(c));
    setForm({
      ...form,
      locales: {
        ...form.locales,
        enabled: enabledList,
        all: form.locales.all.map((r) => (r.code === code ? { ...r, enabled } : r)),
      },
    });
  };

  const field = (key: keyof SeoAdmin, label: string, multiline = false) => (
    <label className="block text-sm">
      <span className="text-muted-foreground">{label}</span>
      {multiline ? (
        <textarea
          className="mt-1 min-h-32 w-full rounded-md border px-3 py-2 font-mono text-xs"
          value={(form?.[key] as string) || ""}
          onChange={(e) => form && setForm({ ...form, [key]: e.target.value })}
        />
      ) : (
        <input
          className="mt-1 w-full rounded-md border px-3 py-2"
          value={(form?.[key] as string) || ""}
          onChange={(e) => form && setForm({ ...form, [key]: e.target.value })}
        />
      )}
    </label>
  );

  const renderSection = () => {
    if (!form) return <p className="text-sm text-muted-foreground">Loading…</p>;

    if (section === "overview") {
      const actions = (overview?.actions as { id: string; title: string; href_section: string }[]) || [];
      const connections = (overview?.connections || form.connections) as SeoAdmin["connections"];
      return (
        <Panel
          title="SEO Overview"
          actions={
            <Button variant="outline" onClick={() => void loadOverview()}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs text-muted-foreground">Enabled languages</div>
              <div className="mt-1 text-2xl font-bold">{(overview?.enabled_locales as string[] | undefined)?.length ?? form.locales?.enabled.length ?? "—"}</div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs text-muted-foreground">Estimated sitemap URLs</div>
              <div className="mt-1 text-2xl font-bold">{(overview?.estimated_sitemap_urls as number) ?? "—"}</div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs text-muted-foreground">IndexNow</div>
              <div className="mt-2">
                <StatusPill status={connections?.indexnow?.status} label={connections?.indexnow?.label} />
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs text-muted-foreground">Search Console API</div>
              <div className="mt-2">
                <StatusPill
                  status={connections?.google_search_console?.status}
                  label={connections?.google_search_console?.label}
                />
              </div>
            </div>
          </div>
          {actions.length ? (
            <div className="rounded-xl border bg-card p-4">
              <div className="text-sm font-medium">Actionable next steps</div>
              <ul className="mt-2 space-y-2 text-sm">
                {actions.map((a) => (
                  <li key={a.id}>
                    <button type="button" className="text-primary underline" onClick={() => setSection(a.href_section as Section)}>
                      {a.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No blocking setup actions.</p>
          )}
          <p className="text-xs text-muted-foreground">{String(overview?.disclaimer || "")}</p>
        </Panel>
      );
    }

    if (section === "live") {
      return (
        <Panel
          title="Live Indexing"
          actions={
            <Button onClick={() => void pingIndexNow()}>
              <PlugZap className="h-4 w-4" /> Ping IndexNow
            </Button>
          }
        >
          <div className="rounded-xl border bg-card p-4 text-sm">
            <StatusPill status={form.connections?.indexnow?.status} label={form.connections?.indexnow?.label} />
            <p className="mt-2 text-muted-foreground">
              Notifies IndexNow hub, Bing, and Yandex. Submission does not guarantee indexing.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {field("indexnow_key", "IndexNow key")}
              <div className="flex items-end">
                <Button disabled={busy} onClick={() => void save()}>
                  <Save className="h-4 w-4" /> Save key
                </Button>
              </div>
            </div>
            {form.indexnow_key_file ? (
              <p className="mt-2">
                Key file:{" "}
                <a className="text-primary underline" href={form.indexnow_key_file} target="_blank" rel="noreferrer">
                  {form.indexnow_key_file}
                </a>
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-sm font-medium">Manual URL inspection</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                className="min-w-[240px] flex-1 rounded-md border px-3 py-2 text-sm"
                placeholder="https://madrasti.online/en/schools/…"
                value={inspectUrl}
                onChange={(e) => setInspectUrl(e.target.value)}
              />
              <Button variant="outline" onClick={() => void inspect()}>
                <Search className="h-4 w-4" /> Inspect
              </Button>
              <a
                className="inline-flex items-center text-sm text-primary underline"
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noreferrer"
              >
                Open Google Search Console
              </a>
            </div>
            {inspectResult ? (
              <pre className="mt-3 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(inspectResult, null, 2)}</pre>
            ) : null}
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-sm font-medium">IndexNow history</div>
            <div className="mt-2 max-h-64 overflow-auto text-xs">
              {history.length === 0 ? (
                <p className="text-muted-foreground">No submissions yet.</p>
              ) : (
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-1 pr-2">When</th>
                      <th className="py-1 pr-2">Trigger</th>
                      <th className="py-1 pr-2">URLs</th>
                      <th className="py-1">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row) => (
                      <tr key={String(row.id)} className="border-b border-border/50">
                        <td className="py-1 pr-2">{String(row.created_at || "")}</td>
                        <td className="py-1 pr-2">{String(row.trigger || "")}</td>
                        <td className="py-1 pr-2">{String(row.url_count || 0)}</td>
                        <td className="py-1">{row.ok ? "ok" : "failed"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-sm font-medium">URL status (evidence-based)</div>
            <div className="mt-2 max-h-48 overflow-auto text-xs">
              {urlStatus.length === 0 ? (
                <p className="text-muted-foreground">No status rows yet.</p>
              ) : (
                urlStatus.slice(0, 40).map((row) => (
                  <div key={String(row.id)} className="border-b border-border/40 py-1">
                    <span className="font-medium">{String(row.status)}</span> · {String(row.url)}
                  </div>
                ))
              )}
            </div>
          </div>
        </Panel>
      );
    }

    if (section === "performance") {
      return (
        <Panel title="Search Performance">
          <EmptyConnected
            label={String(performance?.label || "Not Connected")}
            setup={String(performance?.note || "")}
          />
        </Panel>
      );
    }

    if (section === "keywords") {
      return (
        <Panel title="Keywords & Rankings">
          <EmptyConnected label={String(keywords?.label || "Not Connected")} setup={String(keywords?.note || "")} />
          <p className="text-xs text-muted-foreground">
            Priority markets: {((keywords?.priority_markets as string[]) || []).join(", ")}
          </p>
        </Panel>
      );
    }

    if (section === "competitors") {
      return (
        <Panel title="Competitor Research">
          <EmptyConnected
            label={String(competitors?.label || "Not Connected")}
            setup={String(competitors?.note || "")}
          />
          <label className="block text-sm">
            <span className="text-muted-foreground">Competitor domains (comma-separated)</span>
            <input
              className="mt-1 w-full rounded-md border px-3 py-2"
              value={String((form.integrations?.competitor_domains as string[] | undefined)?.join(", ") || "")}
              onChange={(e) =>
                setForm({
                  ...form,
                  integrations: {
                    ...(form.integrations || {}),
                    competitor_domains: e.target.value
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          </label>
          <Button disabled={busy} onClick={() => void save()}>
            <Save className="h-4 w-4" /> Save competitors
          </Button>
        </Panel>
      );
    }

    if (section === "pages") {
      return (
        <Panel
          title="Pages & Metadata"
          actions={
            <Button disabled={busy} onClick={() => void save()}>
              <Save className="h-4 w-4" /> Save
            </Button>
          }
        >
          <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
            {field("site_name", "Site name")}
            {field("default_meta_title", "Default meta title")}
            <div className="sm:col-span-2">{field("default_meta_description", "Default meta description")}</div>
            <div className="sm:col-span-2">{field("default_og_image", "Default Open Graph image URL")}</div>
          </div>
          <div className="rounded-xl border bg-card p-4 text-sm">
            <p>
              Public chrome strings (titles/descriptions keys) are managed in{" "}
              <Link to="/dashboard/$page" params={{ page: "publicI18n" }} className="text-primary underline">
                System → Public translations
              </Link>
              .
            </p>
            <p className="mt-2 text-muted-foreground">{String(pagesMeta?.note || "")}</p>
          </div>
        </Panel>
      );
    }

    if (section === "audit") {
      const issues = (audit?.issues as { severity: string; code: string; message: string; fix?: string }[]) || [];
      return (
        <Panel
          title="Technical SEO Audit"
          actions={
            <Button disabled={busy} onClick={() => void runAudit()}>
              <ShieldAlert className="h-4 w-4" /> Run Audit
            </Button>
          }
        >
          {!audit ? (
            <p className="text-sm text-muted-foreground">Run an audit to list actionable issues.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm">
                Issues: <strong>{String(audit.issue_count)}</strong> · Paths:{" "}
                {String(audit.sitemap_path_count_estimate)}
              </p>
              {issues.map((i) => (
                <div key={i.code} className="rounded-lg border p-3 text-sm">
                  <div className="font-medium">
                    [{i.severity}] {i.code}
                  </div>
                  <div className="text-muted-foreground">{i.message}</div>
                  {i.fix ? <div className="mt-1 text-xs">Fix: {i.fix}</div> : null}
                </div>
              ))}
            </div>
          )}
        </Panel>
      );
    }

    if (section === "sitemaps") {
      return (
        <Panel title="Sitemaps & Redirects">
          <div className="rounded-xl border bg-card p-4 text-sm space-y-2">
            <p>
              Sitemap index:{" "}
              <a className="text-primary underline" href={form.sitemap_url} target="_blank" rel="noreferrer">
                {form.sitemap_url}
              </a>
            </p>
            <p>
              robots.txt:{" "}
              <a className="text-primary underline" href={form.robots_url} target="_blank" rel="noreferrer">
                {form.robots_url}
              </a>
            </p>
            <p className="text-muted-foreground">
              Unprefixed public URLs permanently redirect to <code>/{"{locale}"}/…</code>. Auth callbacks, invites,
              payments, and dashboards stay unprefixed.
            </p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            {field("robots_txt", "robots.txt", true)}
            <div className="mt-3">
              <Button disabled={busy} onClick={() => void save()}>
                <Save className="h-4 w-4" /> Save robots.txt
              </Button>
            </div>
          </div>
        </Panel>
      );
    }

    if (section === "ai") {
      return (
        <Panel title="AI SEO Recommendations">
          <EmptyConnected
            label={String(recs?.status === "setup_required" ? "Setup required" : recs?.status || "Setup required")}
            setup={String(recs?.note || "")}
          />
        </Panel>
      );
    }

    if (section === "integrations") {
      const integ = form.integrations || {};
      return (
        <Panel
          title="Integrations & Settings"
          actions={
            <Button disabled={busy} onClick={() => void save()}>
              <Save className="h-4 w-4" /> Save
            </Button>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {(["google_search_console", "bing_webmaster", "indexnow", "dataforseo"] as const).map((key) => (
              <div key={key} className="rounded-xl border bg-card p-4 text-sm">
                <div className="font-medium capitalize">{key.replaceAll("_", " ")}</div>
                <div className="mt-2">
                  <StatusPill status={form.connections?.[key]?.status} label={form.connections?.[key]?.label} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{form.connections?.[key]?.setup}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
            {field("gsc_verification", "Google verification meta token")}
            {field("bing_verification", "Bing verification meta token")}
            {field("ga4_measurement_id", "GA4 measurement ID")}
            {field("meta_pixel_id", "Meta pixel ID")}
            {field("tiktok_pixel_id", "TikTok pixel ID")}
            <label className="block text-sm">
              <span className="text-muted-foreground">GSC property URL</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={String(integ.gsc_property || "")}
                onChange={(e) =>
                  setForm({ ...form, integrations: { ...integ, gsc_property: e.target.value } })
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">GSC OAuth refresh token</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={String(integ.gsc_refresh_token || "")}
                onChange={(e) =>
                  setForm({ ...form, integrations: { ...integ, gsc_refresh_token: e.target.value } })
                }
                placeholder="Paste refresh token"
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">Bing Webmaster API key</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={String(integ.bing_api_key || "")}
                onChange={(e) => setForm({ ...form, integrations: { ...integ, bing_api_key: e.target.value } })}
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">DataForSEO login</span>
              <input
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={String(integ.dataforseo_login || "")}
                onChange={(e) =>
                  setForm({ ...form, integrations: { ...integ, dataforseo_login: e.target.value } })
                }
              />
            </label>
            <label className="block text-sm">
              <span className="text-muted-foreground">DataForSEO password</span>
              <input
                type="password"
                className="mt-1 w-full rounded-md border px-3 py-2"
                value={String(integ.dataforseo_password || "")}
                onChange={(e) =>
                  setForm({ ...form, integrations: { ...integ, dataforseo_password: e.target.value } })
                }
              />
            </label>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <Globe2 className="h-4 w-4" /> Languages (24 catalogs kept)
            </div>
            <p className="mb-3 text-xs text-muted-foreground">{form.locales?.catalog_note}</p>
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-muted-foreground">Default language</span>
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={form.locales?.default || "en"}
                  onChange={(e) =>
                    form.locales &&
                    setForm({ ...form, locales: { ...form.locales, default: e.target.value } })
                  }
                >
                  {(form.locales?.all || []).map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.englishName} ({l.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-muted-foreground">x-default</span>
                <select
                  className="mt-1 w-full rounded-md border px-3 py-2"
                  value={form.locales?.x_default || "en"}
                  onChange={(e) =>
                    form.locales &&
                    setForm({ ...form, locales: { ...form.locales, x_default: e.target.value } })
                  }
                >
                  {(form.locales?.all || []).map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.englishName} ({l.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="max-h-80 space-y-2 overflow-auto">
              {(form.locales?.all || []).map((l) => (
                <div key={l.code} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
                  <div>
                    <div className="font-medium">
                      {l.nativeName}{" "}
                      <span className="text-muted-foreground">
                        ({l.code} · {l.dir}
                        {l.priority ? " · priority" : ""})
                      </span>
                    </div>
                  </div>
                  <Switch checked={l.enabled} onCheckedChange={(v) => toggleLocale(l.code, v)} />
                </div>
              ))}
            </div>
          </div>
        </Panel>
      );
    }

    if (section === "activity") {
      return (
        <Panel title="Activity & API Costs">
          <div className="max-h-96 overflow-auto rounded-xl border bg-card p-4 text-xs">
            {activity.length === 0 ? (
              <p className="text-muted-foreground">No API activity recorded yet.</p>
            ) : (
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th className="py-1 pr-2">When</th>
                    <th className="py-1 pr-2">Provider</th>
                    <th className="py-1 pr-2">Action</th>
                    <th className="py-1 pr-2">Units</th>
                    <th className="py-1">Cost µ$</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((row) => (
                    <tr key={String(row.id)} className="border-b border-border/50">
                      <td className="py-1 pr-2">{String(row.created_at || "")}</td>
                      <td className="py-1 pr-2">{String(row.provider || "")}</td>
                      <td className="py-1 pr-2">{String(row.action || "")}</td>
                      <td className="py-1 pr-2">{String(row.units || 0)}</td>
                      <td className="py-1">{String(row.cost_micros || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      );
    }

    return null;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">SEO & indexing</h1>
          <p className="mt-1 text-sm text-muted-foreground">International SEO, sitemaps, IndexNow, and search integrations.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button
            variant="outline"
            onClick={() => void loadAdmin().then(() => loadOverview()).catch((e) => toast.error(String(e)))}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row">
        <nav className="w-full shrink-0 lg:w-56">
          <ul className="space-y-1 rounded-xl border bg-card p-2">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = section === s.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setSection(s.id)}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                      active ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0 flex-1 rounded-xl border bg-card p-4 lg:p-6">{renderSection()}</div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="SEO & indexing guide"
        description="How this admin area connects to search engines"
      >
        <p>All SEO tools live under this menu. Public UI translations stay in System → Public translations (linked from Pages & Metadata).</p>
        <p>
          <strong>IndexNow</strong> notifies Bing and Yandex when URLs change. It does not guarantee indexing.
        </p>
        <p>
          <strong>Google Search Console</strong> and <strong>DataForSEO</strong> show live data only after you add
          credentials. Until then the UI shows Not Connected — never mock stats.
        </p>
        <p>All 24 language JSON catalogs remain in the repo for later updates; use Integrations to enable/disable languages for sitemaps and hreflang.</p>
      </GuideDrawer>
    </div>
  );
}
