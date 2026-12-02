import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Inventory = {
  ok: boolean;
  site: string;
  url: string;
  detail: string;
  configured?: boolean;
  apps?: { code: string; title: string; version?: string }[];
  doctypes?: Record<string, { ok: boolean; status: number; detail?: string; sample_rows?: number }>;
  unsupported?: Record<string, string>;
  version_error?: string | null;
};

export function AdminFrappe() {
  const [data, setData] = useState<Inventory | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const headers: HeadersInit = {};
      const token = getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/modules/ops/admin/frappe`, { headers });
      const body = await res.json();
      if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : `Status ${res.status}`);
      setData(body as Inventory);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach Frappe");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const doctypes = Object.entries(data?.doctypes || {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Frappe integration</h1>
          <p className="mt-1 text-sm text-muted-foreground">Connection, apps and DocTypes verified from the API host.</p>
        </div>
        <Button disabled={busy} onClick={() => void load()}>Test connection</Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!data && !error ? <p className="text-sm text-muted-foreground">Checking the service…</p> : null}
      {data ? (
        <>
          <section className="rounded-2xl border bg-card p-5">
            <p className="font-semibold">{data.ok ? "Connected" : "Not connected"}</p>
            <p className="mt-1 text-sm text-muted-foreground">{data.site}</p>
            <p className="mt-1 text-sm text-muted-foreground">{data.detail}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              API credentials: {data.configured ? "configured on server" : "missing on server"}
            </p>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="font-semibold">Installed applications</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {(data.apps || []).map((app) => (
                <li key={app.code} className="flex justify-between border-b pb-2 last:border-0">
                  <span>{app.title}</span>
                  <span className="text-muted-foreground">{app.version || "—"}</span>
                </li>
              ))}
              {(data.apps || []).length === 0 ? (
                <li className="text-muted-foreground">{data.version_error || "Versions unavailable"}</li>
              ) : null}
            </ul>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="font-semibold">DocTypes</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2">Name</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {doctypes.map(([name, row]) => (
                    <tr key={name} className="border-b last:border-0">
                      <td className="px-2 py-2 font-medium">{name}</td>
                      <td className="px-2 py-2">{row.ok ? "Available" : "Unavailable"}</td>
                      <td className="px-2 py-2 text-muted-foreground">{row.detail || (row.ok ? `${row.sample_rows ?? 0} sample` : `HTTP ${row.status}`)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
