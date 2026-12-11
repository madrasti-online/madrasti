import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type LocaleRow = {
  locale: string;
  nativeName: string;
  englishName: string;
  dir: string;
  total: number;
  translated: number;
  missing: string[];
  percent: number;
  has_override: boolean;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function AdminPublicI18n() {
  const [rows, setRows] = useState<LocaleRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selected, setSelected] = useState("en");

  const selectedRow = useMemo(() => rows.find((r) => r.locale === selected) || null, [rows, selected]);

  const load = async () => {
    const res = await fetch(`${API_BASE}/i18n/public/admin/locales`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as platform admin`);
    const data = (await res.json()) as { locales: LocaleRow[] };
    setRows(data.locales || []);
    if (!data.locales?.some((r) => r.locale === selected) && data.locales?.[0]) {
      setSelected(data.locales[0].locale);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const download = async (locale: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/i18n/public/${locale}.json`, { headers: headers() });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${locale}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${locale}.json`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusy(false);
    }
  };

  const upload = async (locale: string, file: File) => {
    setBusy(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as Record<string, unknown>;
      const res = await fetch(`${API_BASE}/i18n/public/${locale}.json`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const detail = await res.text();
        throw new Error(detail || `Upload failed (${res.status})`);
      }
      toast.success(`Uploaded ${locale}.json`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const reset = async (locale: string) => {
    if (!confirm(`Reset ${locale} to file defaults and discard DB overrides?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/i18n/public/${locale}/reset`, {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) throw new Error(`Reset failed (${res.status})`);
      toast.success(`Reset ${locale}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Public translations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Download or upload locale JSON (English reference + translation). Public website only.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" disabled={busy} onClick={() => void load().catch(() => {})}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Locale</th>
              <th className="px-3 py-2">Coverage</th>
              <th className="px-3 py-2">Override</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.locale}
                className={`border-b last:border-0 ${selected === row.locale ? "bg-primary/5" : ""}`}
              >
                <td className="px-3 py-2">
                  <button type="button" className="text-left font-semibold" onClick={() => setSelected(row.locale)}>
                    {row.locale} — {row.nativeName}
                  </button>
                  <div className="text-xs text-muted-foreground">
                    {row.englishName} · {row.dir}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="font-semibold">{row.percent}%</div>
                  <div className="text-xs text-muted-foreground">
                    {row.translated}/{row.total}
                    {row.missing.length ? ` · ${row.missing.length} missing` : ""}
                  </div>
                </td>
                <td className="px-3 py-2 text-xs">{row.has_override ? "DB override" : "File default"}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void download(row.locale)}>
                      <Download className="mr-1 h-3.5 w-3.5" />
                      Download
                    </Button>
                    <label className="inline-flex">
                      <input
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        disabled={busy}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) void upload(row.locale, file);
                        }}
                      />
                      <span className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-xs font-medium hover:bg-muted">
                        <Upload className="mr-1 h-3.5 w-3.5" />
                        Upload
                      </span>
                    </label>
                    <Button size="sm" variant="ghost" disabled={busy || !row.has_override} onClick={() => void reset(row.locale)}>
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                      Reset
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedRow && selectedRow.missing.length > 0 && (
        <div className="rounded-xl border border-amber-300/50 bg-amber-50/50 p-4 text-sm dark:bg-amber-950/20">
          <b>Missing keys in {selectedRow.locale}</b>
          <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-xs">
            {selectedRow.missing.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </div>
      )}

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Public translations">
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>Each locale JSON includes every key with an English reference (`en`) and the translation (`text`).</p>
          <p>Download a file, edit translations, then upload. Uploads are stored as DB overrides and merge over the shipped file defaults.</p>
          <p>Portals and mobile apps stay Arabic/English only — these catalogs apply to the public website.</p>
          <p>Legal policy body text may still need counsel review after AI draft translation.</p>
        </div>
      </GuideDrawer>
    </div>
  );
}
