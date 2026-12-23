import { useEffect, useMemo, useState } from "react";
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
  open: boolean;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function SchoolModules() {
  const [rows, setRows] = useState<Mod[]>([]);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/modules`, { headers: headers() });
    if (!res.ok) throw new Error(`Could not load modules (${res.status})`);
    const data = (await res.json()) as { modules: Mod[] };
    setRows(data.modules || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const selected = useMemo(() => rows.filter((row) => picked[row.code] && !row.open), [rows, picked]);
  const total = selected.reduce((sum, row) => sum + Number(row.price_gbp || 0), 0);
  const opened = rows.find((row) => row.code === openCode) || null;

  const subscribe = async () => {
    if (!selected.length) {
      toast.error("Select at least one module");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/modules/checkout`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ codes: selected.map((row) => row.code) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Checkout failed");
      if (data.pay_url) window.location.href = data.pay_url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Modules</h1>
        <Button disabled={busy || selected.length === 0} onClick={() => void subscribe()}>
          Subscribe{selected.length ? ` · £${total.toFixed(2)}` : ""}
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((row) => (
          <article key={row.code} className="rounded-2xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{row.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">£{Number(row.price_gbp).toFixed(2)} / month</p>
              </div>
              {row.open ? (
                <span className="text-xs font-semibold text-emerald-700">Open</span>
              ) : (
                <Switch
                  checked={Boolean(picked[row.code])}
                  onCheckedChange={(value) => setPicked((prev) => ({ ...prev, [row.code]: value }))}
                />
              )}
            </div>
            <Button className="mt-3" size="sm" variant="outline" onClick={() => setOpenCode(row.code)}>
              Open
            </Button>
          </article>
        ))}
      </div>

      {opened ? (
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="text-xl font-bold">{opened.name}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{opened.description}</p>
          <p className="mt-3 text-sm font-medium">£{Number(opened.price_gbp).toFixed(2)} / month</p>
        </section>
      ) : null}
    </div>
  );
}
