import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Mod = {
  code: string;
  name: string;
  description: string;
  price_gbp: number;
  is_active: boolean;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function AdminSchoolModules() {
  const [rows, setRows] = useState<Mod[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/school-modules`, { headers: headers() });
    if (!res.ok) throw new Error("Could not load modules");
    setRows((await res.json()) as Mod[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const save = async (row: Mod) => {
    setBusy(row.code);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/school-modules/${encodeURIComponent(row.code)}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          name: row.name,
          description: row.description,
          price_gbp: Number(row.price_gbp),
          is_active: row.is_active,
        }),
      });
      if (!res.ok) throw new Error("Save failed");
      toast.success("Saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">School modules</h1>
      {rows.map((row) => (
        <section key={row.code} className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
          <label className="text-sm">
            Name
            <input
              className="mt-1 w-full rounded-md border px-3 py-2"
              value={row.name}
              onChange={(e) => setRows((prev) => prev.map((item) => (item.code === row.code ? { ...item, name: e.target.value } : item)))}
            />
          </label>
          <label className="text-sm">
            Monthly price £
            <input
              className="mt-1 w-full rounded-md border px-3 py-2"
              type="number"
              min="0"
              step="0.01"
              value={row.price_gbp}
              onChange={(e) =>
                setRows((prev) => prev.map((item) => (item.code === row.code ? { ...item, price_gbp: Number(e.target.value) } : item)))
              }
            />
          </label>
          <label className="text-sm md:col-span-2">
            Description
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2"
              rows={3}
              value={row.description}
              onChange={(e) =>
                setRows((prev) => prev.map((item) => (item.code === row.code ? { ...item, description: e.target.value } : item)))
              }
            />
          </label>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Available</span>
            <Switch
              checked={row.is_active}
              onCheckedChange={(value) =>
                setRows((prev) => prev.map((item) => (item.code === row.code ? { ...item, is_active: value } : item)))
              }
            />
          </label>
          <div className="flex justify-end">
            <Button disabled={busy === row.code} onClick={() => void save(row)}>
              Save
            </Button>
          </div>
        </section>
      ))}
    </div>
  );
}
