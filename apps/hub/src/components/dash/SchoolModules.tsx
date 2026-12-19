import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Mod = {
  code: string;
  name: string;
  description?: string | null;
  kind: string;
  enabled: boolean;
  locked: boolean;
  can_change?: boolean;
  can_enable?: boolean;
};

export function SchoolModules() {
  const [rows, setRows] = useState<Mod[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/org`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status}) — sign in as school staff`);
    const list = (await res.json()) as Mod[];
    // Transport add-on deferred — hide until we offer routes
    setRows(list.filter((m) => m.code !== "transport"));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const toggle = async (m: Mod) => {
    if (m.locked) return;
    setBusy(m.code);
    try {
      const res = await fetch(`${API_BASE}/modules/org/${encodeURIComponent(m.code)}/toggle`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ enabled: !m.enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Failed (${res.status})`);
      toast.success(`${m.name}: ${data.enabled ? "Enabled" : "Disabled"}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Toggle failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Modules</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Turn paid school modules on or off. Core modules stay enabled.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Module</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Kind</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.code} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{m.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{m.description || "—"}</td>
                <td className="px-3 py-2">{m.kind}</td>
                <td className="px-3 py-2">{m.enabled ? "Enabled" : "Disabled"}</td>
                <td className="px-3 py-2">
                  {m.locked ? (
                    <span className="text-xs text-muted-foreground">Core</span>
                  ) : m.enabled && m.can_change ? (
                    <Button size="sm" variant="outline" disabled={busy === m.code} onClick={() => void toggle(m)}>
                      Disable
                    </Button>
                  ) : !m.enabled && m.can_enable ? (
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={busy === m.code} onClick={() => void toggle(m)}>
                        Enable
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy === m.code}
                        onClick={() => {
                          setBusy(m.code);
                          void fetch(`${API_BASE}/modules/org/${encodeURIComponent(m.code)}/checkout`, {
                            method: "POST",
                            headers: headers(),
                            body: JSON.stringify({ enabled: true }),
                          })
                            .then(async (res) => {
                              const data = await res.json();
                              if (!res.ok) throw new Error(data.detail || "Checkout failed");
                              if (data.pay_url) window.location.href = data.pay_url;
                            })
                            .catch((e) => toast.error(e instanceof Error ? e.message : "Checkout failed"))
                            .finally(() => setBusy(null));
                        }}
                      >
                        Checkout
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {m.can_change === false ? "Ask the school admin" : "Needs an active subscription"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No modules
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
