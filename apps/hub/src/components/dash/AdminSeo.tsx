import { useEffect, useState } from "react";
import { PlugZap, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type SeoAdmin = {
  site_name: string;
  default_meta_title?: string | null;
  default_meta_description?: string | null;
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
};

const empty: SeoAdmin = {
  site_name: "Madrasti",
  default_meta_title: "",
  default_meta_description: "",
  ga4_measurement_id: "",
  meta_pixel_id: "",
  tiktok_pixel_id: "",
  gsc_verification: "",
  bing_verification: "",
  indexnow_key: "",
  robots_txt: "",
};

export function AdminSeo() {
  const [form, setForm] = useState<SeoAdmin>(empty);
  const [meta, setMeta] = useState<Pick<SeoAdmin, "sitemap_url" | "robots_url" | "indexnow_key_file" | "hub_public_url">>({});
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/seo/admin`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as platform admin`);
    const data = (await res.json()) as SeoAdmin;
    setForm({
      site_name: data.site_name || "Madrasti",
      default_meta_title: data.default_meta_title || "",
      default_meta_description: data.default_meta_description || "",
      ga4_measurement_id: data.ga4_measurement_id || "",
      meta_pixel_id: data.meta_pixel_id || "",
      tiktok_pixel_id: data.tiktok_pixel_id || "",
      gsc_verification: data.gsc_verification || "",
      bing_verification: data.bing_verification || "",
      indexnow_key: data.indexnow_key || "",
      robots_txt: data.robots_txt || "",
    });
    setMeta({
      sitemap_url: data.sitemap_url,
      robots_url: data.robots_url,
      indexnow_key_file: data.indexnow_key_file,
      hub_public_url: data.hub_public_url,
    });
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/seo/admin`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success("SEO settings saved");
      await load();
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
        headers: headers(),
        body: JSON.stringify({ include_sitemap_urls: true, urls: [] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `IndexNow failed (${res.status})`);
      if (data.ok) toast.success(data.detail || `Submitted ${data.url_count} URLs`);
      else toast.error(data.detail || "IndexNow failed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "IndexNow failed");
    }
  };

  const field = (key: keyof SeoAdmin, label: string, multiline = false) => (
    <label className="block text-sm">
      <span className="text-muted-foreground">{label}</span>
      {multiline ? (
        <textarea
          className="mt-1 min-h-32 w-full rounded-md border px-3 py-2 font-mono text-xs"
          value={(form[key] as string) || ""}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      ) : (
        <input
          className="mt-1 w-full rounded-md border px-3 py-2"
          value={(form[key] as string) || ""}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      )}
    </label>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">SEO & indexing</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Meta defaults, analytics, robots, sitemap, and IndexNow for search engines.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button variant="outline" onClick={() => void pingIndexNow()}>
            <PlugZap className="h-4 w-4" /> Ping IndexNow
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            <Save className="h-4 w-4" /> Save
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-4 text-sm">
        <p>
          <span className="text-muted-foreground">Sitemap: </span>
          <a className="text-primary underline" href={`${API_BASE.replace(/\/api\/v1$/, "")}/sitemap.xml`} target="_blank" rel="noreferrer">
            API /sitemap.xml
          </a>
          {meta.sitemap_url ? <span className="text-muted-foreground"> · public host should mirror {meta.sitemap_url}</span> : null}
        </p>
        <p className="mt-1">
          <span className="text-muted-foreground">Robots: </span>
          <a className="text-primary underline" href={`${API_BASE.replace(/\/api\/v1$/, "")}/robots.txt`} target="_blank" rel="noreferrer">
            API /robots.txt
          </a>
        </p>
        {form.indexnow_key ? (
          <p className="mt-1">
            <span className="text-muted-foreground">IndexNow key file: </span>
            <a
              className="text-primary underline"
              href={`${API_BASE.replace(/\/api\/v1$/, "")}/${form.indexnow_key}.txt`}
              target="_blank"
              rel="noreferrer"
            >
              /{form.indexnow_key}.txt
            </a>
          </p>
        ) : null}
      </div>

      <div className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2">
        {field("site_name", "Site name")}
        {field("default_meta_title", "Default meta title")}
        <div className="sm:col-span-2">{field("default_meta_description", "Default meta description")}</div>
        {field("ga4_measurement_id", "GA4 measurement ID")}
        {field("meta_pixel_id", "Meta pixel ID")}
        {field("tiktok_pixel_id", "TikTok pixel ID")}
        {field("gsc_verification", "Google Search Console verification")}
        {field("bing_verification", "Bing verification")}
        {field("indexnow_key", "IndexNow key")}
        <div className="sm:col-span-2">{field("robots_txt", "robots.txt", true)}</div>
      </div>
    </div>
  );
}
