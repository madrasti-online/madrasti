import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type CaseRow = {
  id: number;
  ref_code: string;
  school_name?: string | null;
  student_name: string;
  category: string;
  summary: string;
  reported_by?: string | null;
  severity: string;
  status: string;
  created_at?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function SafeguardingCases({ scope }: { scope: "school" | "admin" }) {
  const [rows, setRows] = useState<CaseRow[]>([]);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState({
    student_name: "",
    category: "Wellbeing",
    summary: "",
    reported_by: "",
    severity: "Normal",
    status: "Open",
  });

  const load = async () => {
    const q = filter ? `?status=${encodeURIComponent(filter)}` : "";
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding${q}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as CaseRow[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [filter]);

  const create = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(form),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Create failed");
    toast.success("Case logged");
    setForm({ student_name: "", category: "Wellbeing", summary: "", reported_by: "", severity: "Normal", status: "Open" });
    await load();
  };

  const setStatus = async (id: number, status: string) => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Update failed");
    toast.success(status);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Safeguarding cases</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {scope === "admin" ? "Platform view of school safeguarding logs." : "Confidential school records — update status as you review."}
          </p>
        </div>
        <div className="flex gap-2">
          <select className="rounded-md border px-3 py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Open">Open</option>
            <option value="Under review">Under review</option>
            <option value="Closed">Closed</option>
          </select>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-3">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Student name" value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
          <option>Wellbeing</option>
          <option>Attendance</option>
          <option>Online safety</option>
          <option>Behaviour</option>
          <option>Other</option>
        </select>
        <select className="rounded-md border px-3 py-2 text-sm" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
          <option>Low</option>
          <option>Normal</option>
          <option>High</option>
        </select>
        <input className="rounded-md border px-3 py-2 text-sm md:col-span-3" placeholder="Summary" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        <Button
          className="md:col-span-3"
          disabled={!form.student_name.trim() || !form.summary.trim()}
          onClick={() => void create().catch((e) => toast.error(String(e)))}
        >
          <Plus className="h-4 w-4" /> Log case
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Ref</th>
              {scope === "admin" && <th className="px-3 py-2">School</th>}
              <th className="px-3 py-2">Student</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Severity</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0 align-top">
                <td className="px-3 py-2 font-medium">{r.ref_code}</td>
                {scope === "admin" && <td className="px-3 py-2">{r.school_name || "—"}</td>}
                <td className="px-3 py-2">
                  <div className="font-medium">{r.student_name}</div>
                  <div className="text-xs text-muted-foreground line-clamp-2">{r.summary}</div>
                </td>
                <td className="px-3 py-2">{r.category}</td>
                <td className="px-3 py-2">{r.severity}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2 space-x-1 whitespace-nowrap">
                  {r.status !== "Under review" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(r.id, "Under review").catch((e) => toast.error(String(e)))}>
                      Review
                    </Button>
                  )}
                  {r.status !== "Closed" && (
                    <Button size="sm" variant="ghost" onClick={() => void setStatus(r.id, "Closed").catch((e) => toast.error(String(e)))}>
                      Close
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={scope === "admin" ? 7 : 6}>
                  No cases logged.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
