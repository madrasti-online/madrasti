import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Monitoring = {
  frappe?: { ok?: boolean; site?: string; configured?: boolean; detail?: string; apps?: { title: string; version?: string }[] };
  schools_provisioned?: number;
  failed_operations?: { id: number; organisation_id?: number | null; action: string; detail?: string | null; created_at?: string | null }[];
  recent_logs?: { id: number; action: string; ok: boolean; created_at?: string | null }[];
  backup_status?: string;
};

type ClientRow = {
  id: number;
  name: string;
  commission_percent: number | null;
  max_free_demos?: number | null;
};

export function AdminHrFinance() {
  const [percent, setPercent] = useState("30");
  const [maxDemos, setMaxDemos] = useState("2");
  const [schools, setSchools] = useState<ClientRow[]>([]);
  const [tutors, setTutors] = useState<ClientRow[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [schoolPct, setSchoolPct] = useState("");
  const [tutorId, setTutorId] = useState("");
  const [tutorPct, setTutorPct] = useState("");
  const [tutorDemos, setTutorDemos] = useState("");
  const [monitoring, setMonitoring] = useState<Monitoring | null>(null);
  const [commissions, setCommissions] = useState<
    { id: number; organisation_id: number; invoice_id: number; gross_amount: number; commission_percent: number; commission_amount: number; status: string }[]
  >([]);
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const [c, m, rows] = await Promise.all([
      fetch(`${API_BASE}/modules/hr_finance/admin/commission`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/admin/monitoring`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/admin/commissions`, { headers: headers() }),
    ]);
    const cd = await c.json();
    const md = await m.json();
    const rd = await rows.json();
    if (!c.ok) throw new Error(cd.detail || "Commission failed");
    if (!m.ok) throw new Error(md.detail || "Monitoring failed");
    if (!rows.ok) throw new Error(rd.detail || "Commission rows failed");
    setPercent(String(cd.default_commission_percent ?? 30));
    setMaxDemos(String(cd.max_free_demos_per_email ?? 2));
    setSchools((cd.schools || []) as ClientRow[]);
    setTutors((cd.tutors || []) as ClientRow[]);
    setMonitoring(md as Monitoring);
    setCommissions(rd as typeof commissions);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const saveDefaults = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/admin/commission`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({
          default_commission_percent: Number(percent),
          max_free_demos_per_email: Number(maxDemos),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      toast.success("Defaults saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const saveSchool = async () => {
    if (!schoolId) return toast.error("Pick a school");
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/admin/commission`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({
          default_commission_percent: Number(percent),
          organisation_id: Number(schoolId),
          organisation_commission_percent: schoolPct === "" ? null : Number(schoolPct),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Save failed");
      toast.success("School commission saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const saveTutor = async () => {
    if (!tutorId) return toast.error("Pick a tutor");
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/admin/commission`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({
          default_commission_percent: Number(percent),
          tutor_profile_id: Number(tutorId),
          tutor_commission_percent: tutorPct === "" ? null : Number(tutorPct),
          tutor_max_free_demos: tutorDemos === "" ? null : Number(tutorDemos),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Save failed");
      toast.success("Tutor commission saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const reminders = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/admin/expiry-reminders`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Reminders failed");
      toast.success(`Sent ${(data.sent || []).length} reminder(s)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Reminders failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">HR & Finance management</h1>
        <p className="mt-1 text-sm text-muted-foreground">Commission per client, free demos, monitoring.</p>
      </div>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Platform defaults</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Commission %
            <input className="mt-1 block w-32 rounded-md border px-3 py-2 text-sm" type="number" min="0" max="100" step="0.001" value={percent} onChange={(e) => setPercent(e.target.value)} />
          </label>
          <label className="text-sm">
            Free demos / email
            <input className="mt-1 block w-32 rounded-md border px-3 py-2 text-sm" type="number" min="0" max="50" value={maxDemos} onChange={(e) => setMaxDemos(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void saveDefaults()}>Save defaults</Button>
          <Button variant="outline" disabled={busy} onClick={() => void reminders()}>Run 30/15/7 reminders</Button>
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Per-school commission</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            School
            <select className="mt-1 block min-w-[220px] rounded-md border px-3 py-2 text-sm" value={schoolId} onChange={(e) => {
              setSchoolId(e.target.value);
              const s = schools.find((x) => String(x.id) === e.target.value);
              setSchoolPct(s?.commission_percent != null ? String(s.commission_percent) : "");
            }}>
              <option value="">Select…</option>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>{s.name}{s.commission_percent != null ? ` (${s.commission_percent}%)` : ""}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Commission % (blank = default)
            <input className="mt-1 block w-32 rounded-md border px-3 py-2 text-sm" type="number" min="0" max="100" step="0.001" value={schoolPct} onChange={(e) => setSchoolPct(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void saveSchool()}>Save school</Button>
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Per-tutor commission & demos</h2>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Tutor
            <select className="mt-1 block min-w-[220px] rounded-md border px-3 py-2 text-sm" value={tutorId} onChange={(e) => {
              setTutorId(e.target.value);
              const t = tutors.find((x) => String(x.id) === e.target.value);
              setTutorPct(t?.commission_percent != null ? String(t.commission_percent) : "");
              setTutorDemos(t?.max_free_demos != null ? String(t.max_free_demos) : "");
            }}>
              <option value="">Select…</option>
              {tutors.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Commission %
            <input className="mt-1 block w-32 rounded-md border px-3 py-2 text-sm" type="number" min="0" max="100" step="0.001" value={tutorPct} onChange={(e) => setTutorPct(e.target.value)} />
          </label>
          <label className="text-sm">
            Max free demos
            <input className="mt-1 block w-32 rounded-md border px-3 py-2 text-sm" type="number" min="0" max="50" value={tutorDemos} onChange={(e) => setTutorDemos(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void saveTutor()}>Save tutor</Button>
        </div>
      </section>
      {monitoring ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Frappe</div>
            <div className="mt-1 text-xl font-bold">{monitoring.frappe?.ok ? "Connected" : "Down"}</div>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Schools provisioned</div>
            <div className="mt-1 text-xl font-bold">{monitoring.schools_provisioned ?? 0}</div>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Failed ops</div>
            <div className="mt-1 text-xl font-bold">{monitoring.failed_operations?.length ?? 0}</div>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Backup</div>
            <div className="mt-1 text-xl font-bold">{monitoring.backup_status || "not available"}</div>
          </div>
        </section>
      ) : null}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Commission records</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Org</th>
                <th className="px-2 py-2">Invoice</th>
                <th className="px-2 py-2">Gross</th>
                <th className="px-2 py-2">%</th>
                <th className="px-2 py-2">Commission</th>
                <th className="px-2 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {commissions.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-2 py-2">{r.organisation_id}</td>
                  <td className="px-2 py-2">{r.invoice_id}</td>
                  <td className="px-2 py-2">{r.gross_amount}</td>
                  <td className="px-2 py-2">{r.commission_percent}</td>
                  <td className="px-2 py-2">{r.commission_amount}</td>
                  <td className="px-2 py-2">{r.status}</td>
                </tr>
              ))}
              {commissions.length === 0 ? (
                <tr><td colSpan={6} className="px-2 py-6 text-center text-muted-foreground">No commission rows yet</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
