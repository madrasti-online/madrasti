import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type CatMeta = { code: string; label: string };
type OptionRow = {
  id: number;
  category: string;
  label: string;
  label_ar?: string | null;
  description?: string | null;
  description_ar?: string | null;
  code: string;
  is_active: boolean;
  sort_order: number;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function AdminTeachingCatalog() {
  const [categories, setCategories] = useState<CatMeta[]>([]);
  const [options, setOptions] = useState<Record<string, OptionRow[]>>({});
  const [tab, setTab] = useState("language");
  const [guideOpen, setGuideOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | "add" | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newLabelAr, setNewLabelAr] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newDescAr, setNewDescAr] = useState("");

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/teaching-options`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as {
      categories: CatMeta[];
      options: Record<string, OptionRow[]>;
    };
    setCategories(data.categories || []);
    setOptions(data.options || {});
    if (data.categories?.length && !data.categories.some((c) => c.code === tab)) {
      setTab(data.categories[0]!.code);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(
    () => [...(options[tab] || [])].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [options, tab],
  );
  const activeTab = categories.find((c) => c.code === tab);
  const busy = busyId !== null;

  const patch = async (id: number, body: Record<string, unknown>, ok?: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/teaching-options/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || `Update failed (${res.status})`);
      // Optimistic local update so the switch doesn't snap back
      setOptions((prev) => {
        const list = [...(prev[tab] || [])];
        const idx = list.findIndex((r) => r.id === id);
        if (idx >= 0) list[idx] = { ...list[idx]!, ...(data as OptionRow) };
        return { ...prev, [tab]: list };
      });
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
      await load().catch(() => undefined);
    } finally {
      setBusyId(null);
    }
  };

  const move = async (row: OptionRow, direction: "up" | "down") => {
    const idx = rows.findIndex((r) => r.id === row.id);
    const swapWith = direction === "up" ? rows[idx - 1] : rows[idx + 1];
    if (!swapWith) return;
    setBusyId(row.id);
    try {
      await Promise.all([
        fetch(`${API_BASE}/modules/ops/admin/teaching-options/${row.id}`, {
          method: "PATCH",
          headers: headers(),
          body: JSON.stringify({ sort_order: swapWith.sort_order }),
        }).then(async (res) => {
          if (!res.ok) throw new Error((await res.json()).detail || "Reorder failed");
        }),
        fetch(`${API_BASE}/modules/ops/admin/teaching-options/${swapWith.id}`, {
          method: "PATCH",
          headers: headers(),
          body: JSON.stringify({ sort_order: row.sort_order }),
        }).then(async (res) => {
          if (!res.ok) throw new Error((await res.json()).detail || "Reorder failed");
        }),
      ]);
      toast.success("Order updated");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reorder failed");
    } finally {
      setBusyId(null);
    }
  };

  const add = async () => {
    const label = newLabel.trim();
    if (!label) return;
    setBusyId("add");
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/teaching-options`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          category: tab,
          label,
          label_ar: newLabelAr.trim() || null,
          description: newDesc.trim() || null,
          description_ar: newDescAr.trim() || null,
          is_active: false,
          sort_order: rows.length ? Math.max(...rows.map((r) => r.sort_order)) + 10 : 10,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Create failed (${res.status})`);
      setNewLabel("");
      setNewLabelAr("");
      setNewDesc("");
      setNewDescAr("");
      toast.success("Option added and kept hidden until you turn it on");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: number) => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/teaching-options/${id}`, {
        method: "DELETE",
        headers: headers(),
      });
      if (!res.ok && res.status !== 204) {
        throw new Error((await res.json()).detail || `Delete failed (${res.status})`);
      }
      toast.success("Option removed");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Teaching catalog</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Teaching catalog"
        description="Options shown on the homepage, search, subject interest, and registration."
      >
        <p>
          Use the <strong>Teaching languages</strong> tab to add or remove languages. Changes appear immediately on the tutor Registration details Teaching profile (Teaching languages / Other languages).
        </p>
        <p>
          Keep an <strong>Others</strong> language option so tutors can select it when their language is not listed. Subjects can also include Others.
        </p>
        <p>
          Toggle <strong>Visible</strong> on to show a subject or language on the homepage under What would you like to learn, in search, and when a parent opens a subject interest. Lessons stay in place. Toggle Visible off to hide the option from those pages without deleting it.
        </p>
        <p>New options start hidden. Use order arrows to control list order. School pages use Arabic labels when the school is in an Arabic-speaking country, and tutor pages use Arabic labels when the tutor teaches Arabic.</p>
      </GuideDrawer>

      <div className="flex flex-wrap gap-2">
        {categories.map((c) => (
          <Button key={c.code} variant={tab === c.code ? "default" : "outline"} onClick={() => setTab(c.code)}>
            {c.label}
          </Button>
        ))}
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{activeTab?.label || "Options"}</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 w-24">Order</th>
                <th className="px-3 py-2">English</th>
                <th className="px-3 py-2">Arabic</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2">Visible</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id} className={`border-b last:border-0 ${!r.is_active ? "bg-muted/20 opacity-80" : ""}`}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || idx === 0}
                        onClick={() => void move(r, "up")}
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || idx === rows.length - 1}
                        onClick={() => void move(r, "down")}
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      className="w-full rounded-md border bg-background px-2 py-1.5 font-medium"
                      defaultValue={r.label}
                      key={`en-${r.id}-${r.label}`}
                      disabled={busyId === r.id}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v && v !== r.label) void patch(r.id, { label: v }, "English updated");
                      }}
                    />
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{r.code}</p>
                  </td>
                  <td className="px-3 py-2" dir="rtl">
                    <input
                      className="w-full rounded-md border bg-background px-2 py-1.5 text-right"
                      defaultValue={r.label_ar || ""}
                      key={`ar-${r.id}-${r.label_ar || ""}`}
                      placeholder="العربية"
                      disabled={busyId === r.id}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== (r.label_ar || "")) void patch(r.id, { label_ar: v || null }, "Arabic updated");
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <textarea
                      className="min-h-[52px] w-full rounded-md border bg-background px-2 py-1.5 text-xs"
                      defaultValue={r.description || ""}
                      key={`desc-${r.id}-${r.description || ""}`}
                      placeholder="Optional description (EN)"
                      disabled={busyId === r.id}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== (r.description || "")) void patch(r.id, { description: v || null }, "Description updated");
                      }}
                    />
                    <textarea
                      className="mt-1 min-h-[40px] w-full rounded-md border bg-background px-2 py-1.5 text-xs text-right"
                      defaultValue={r.description_ar || ""}
                      key={`desc-ar-${r.id}-${r.description_ar || ""}`}
                      placeholder="وصف (عربي)"
                      dir="rtl"
                      disabled={busyId === r.id}
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v !== (r.description_ar || "")) {
                          void patch(r.id, { description_ar: v || null }, "Arabic description updated");
                        }
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="inline-flex items-center gap-2 text-sm">
                      <Switch
                        checked={Boolean(r.is_active)}
                        disabled={busyId === r.id}
                        onCheckedChange={(v) => void patch(r.id, { is_active: v }, v ? "Shown everywhere" : "Hidden everywhere")}
                      />
                      <span className={r.is_active ? "text-emerald-700" : "text-muted-foreground"}>
                        {r.is_active ? "On" : "Off"}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </Button>
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    No options yet — add one below.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 rounded-2xl border bg-muted/20 p-4">
          <h3 className="text-sm font-semibold">
            Add {activeTab?.label?.replace(/taught|teaching/i, "").trim().toLowerCase() || "option"}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">
              English label
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Malay, Hifz, KS2…"
              />
            </label>
            <label className="text-sm font-medium" dir="rtl">
              Arabic label
              <input
                className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-right"
                value={newLabelAr}
                onChange={(e) => setNewLabelAr(e.target.value)}
                placeholder="مثال: اللغة الملايوية"
              />
            </label>
            <label className="text-sm font-medium sm:col-span-1">
              Description (English)
              <textarea
                className="mt-1 min-h-[72px] w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional help text shown with this option"
              />
            </label>
            <label className="text-sm font-medium" dir="rtl">
              Description (Arabic)
              <textarea
                className="mt-1 min-h-[72px] w-full rounded-md border bg-background px-3 py-2 text-right text-sm"
                value={newDescAr}
                onChange={(e) => setNewDescAr(e.target.value)}
                placeholder="وصف اختياري"
              />
            </label>
          </div>
          <Button disabled={busy || !newLabel.trim()} onClick={() => void add()}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </section>
    </div>
  );
}
