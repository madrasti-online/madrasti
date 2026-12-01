import { useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Campaign = {
  id: number;
  name: string;
  channel: string;
  audience: string;
  message: string;
  budget_gbp?: number | null;
  status: string;
  scope?: string;
  school_name?: string | null;
  created_at?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function MarketingCampaigns({ scope }: { scope: "school" | "admin" }) {
  const [rows, setRows] = useState<Campaign[]>([]);
  const [form, setForm] = useState({
    name: "",
    channel: "email",
    audience: scope === "admin" ? "All users" : "All parents",
    message: "",
    budget_gbp: "",
    status: "Draft",
  });

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Campaign[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const create = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        name: form.name,
        channel: form.channel,
        audience: form.audience,
        message: form.message,
        budget_gbp: form.budget_gbp ? Number(form.budget_gbp) : null,
        status: form.status,
      }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Create failed");
    toast.success("Campaign saved");
    setForm({
      name: "",
      channel: "email",
      audience: scope === "admin" ? "All users" : "All parents",
      message: "",
      budget_gbp: "",
      status: "Draft",
    });
    await load();
  };

  const setStatus = async (id: number, status: string) => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Update failed");
    toast.success(status);
    await load();
  };

  const remove = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/campaigns/${id}`, { method: "DELETE", headers: headers() });
    if (!res.ok && res.status !== 204) throw new Error("Delete failed");
    toast.success("Deleted");
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Marketing campaigns</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scope === "admin" ? "Platform growth campaigns." : "School parent / community outreach."}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-3">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Campaign name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
          <option value="email">Email</option>
          <option value="sms">SMS</option>
          <option value="in_app">In-app</option>
          <option value="ads">Ads</option>
        </select>
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })} />
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Budget £ (optional)" value={form.budget_gbp} onChange={(e) => setForm({ ...form, budget_gbp: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option value="Draft">Draft</option>
          <option value="Scheduled">Scheduled</option>
          <option value="Active">Active</option>
        </select>
        <textarea className="rounded-md border px-3 py-2 text-sm md:col-span-3" rows={3} placeholder="Message / creative" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
        <Button
          className="md:col-span-3"
          disabled={!form.name.trim() || !form.message.trim()}
          onClick={() => void create().catch((e) => toast.error(String(e)))}
        >
          <Plus className="h-4 w-4" /> Create campaign
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Campaign</th>
              <th className="px-3 py-2">Channel</th>
              <th className="px-3 py-2">Audience</th>
              <th className="px-3 py-2">Budget</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground line-clamp-2">{r.message}</div>
                  {scope === "admin" && r.school_name && <div className="text-xs text-muted-foreground">School: {r.school_name}</div>}
                </td>
                <td className="px-3 py-2">{r.channel}</td>
                <td className="px-3 py-2">{r.audience}</td>
                <td className="px-3 py-2">{r.budget_gbp != null ? `£${r.budget_gbp}` : "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2 space-x-1 whitespace-nowrap">
                  {r.status === "Draft" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(r.id, "Active").catch((e) => toast.error(String(e)))}>
                      Activate
                    </Button>
                  )}
                  {r.status === "Active" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(r.id, "Sent").catch((e) => toast.error(String(e)))}>
                      Mark sent
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => void remove(r.id).catch((e) => toast.error(String(e)))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={6}>
                  No campaigns yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
