import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { apiMe, getAccessToken } from "@/lib/api-auth";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { ReportSafetyConcern } from "@/components/dash/ReportSafetyConcern";

type CaseRow = {
  id: number;
  ref_code: string;
  school_name?: string | null;
  student_name: string;
  category: string;
  category_label?: string;
  summary?: string;
  reported_by?: string | null;
  severity: string;
  status: string;
  jurisdiction?: string;
  assigned_officer_user_id?: number | null;
  immediate_danger?: boolean;
  follow_up_on?: string | null;
  created_at?: string | null;
  notes?: { id: number; body: string; created_at?: string | null }[];
  actions?: { id: number; action_type: string; body: string; created_at?: string | null }[];
  history?: { id: number; action: string; detail?: string | null; created_at?: string | null }[];
  closure_reason?: string | null;
  external_referral?: string | null;
};

type Officer = {
  id: number;
  role: string;
  full_name: string;
  position?: string | null;
  email: string;
  phone?: string | null;
  user_id?: number | null;
  confirmed: boolean;
  is_active: boolean;
};

type Meta = { can_manage_cases?: boolean; is_platform_officer?: boolean; school_safeguarding_ready?: boolean };

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const emptyOfficerForm = {
  role: "dsl",
  full_name: "",
  position: "",
  email: "",
  phone: "",
  confirmed: true,
  link_current_user: true,
};

export function SafeguardingCases({ scope }: { scope: "school" | "admin" }) {
  const [rows, setRows] = useState<CaseRow[]>([]);
  const [filter, setFilter] = useState("");
  const [severity, setSeverity] = useState("");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [stats, setStats] = useState<{ total?: number; open?: number } | null>(null);
  const [detail, setDetail] = useState<CaseRow | null>(null);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [guide, setGuide] = useState(false);
  const [tab, setTab] = useState<"cases" | "report" | "officers">("officers");
  const [note, setNote] = useState("");
  const [actionBody, setActionBody] = useState("");
  const [closeReason, setCloseReason] = useState("");
  const [officerForm, setOfficerForm] = useState(emptyOfficerForm);
  const [appointing, setAppointing] = useState(false);

  const canManage = Boolean(meta?.can_manage_cases);
  const officerTitle = scope === "admin" ? "Madrasti safeguarding lead" : "School designated safeguarding lead";

  const load = async () => {
    const q = new URLSearchParams();
    if (filter) q.set("status", filter);
    if (severity) q.set("severity", severity);
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding?${q}`, { headers: headers() });
    if (res.status === 403) {
      setRows([]);
      return;
    }
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as CaseRow[]);
  };

  const loadMeta = async () => {
    const [m, s, o] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/safeguarding/meta`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/safeguarding/stats`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/safeguarding/officers`, { headers: headers() }),
    ]);
    if (m.ok) {
      const next = (await m.json()) as Meta;
      setMeta(next);
      if (next.can_manage_cases) setTab((t) => (t === "officers" && !rows.length ? "cases" : t));
    }
    if (s.ok) setStats((await s.json()) as { total?: number; open?: number });
    if (o.ok) setOfficers((await o.json()) as Officer[]);
  };

  useEffect(() => {
    void (async () => {
      try {
        const me = await apiMe();
        if (me) {
          setOfficerForm((f) => ({
            ...f,
            full_name: f.full_name || me.full_name || "",
            email: f.email || me.email || "",
            position: f.position || officerTitle,
          }));
        }
      } catch {
        /* ignore */
      }
    })();
  }, [officerTitle]);

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    void loadMeta().catch(() => undefined);
  }, [filter, severity]);

  const openCase = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${id}`, { headers: headers() });
    if (!res.ok) throw new Error((await res.json()).detail || "Cannot open case");
    setDetail((await res.json()) as CaseRow);
    setTab("cases");
  };

  const patch = async (id: number, body: Record<string, unknown>) => {
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Update failed");
    toast.success("Updated");
    await load();
    await openCase(id);
  };

  const addNote = async () => {
    if (!detail || !note.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/notes`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ body: note.trim() }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Note failed");
    setNote("");
    toast.success("Note saved on the case");
    await openCase(detail.id);
  };

  const addAction = async () => {
    if (!detail || !actionBody.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/actions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ action_type: "update", body: actionBody.trim() }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Action failed");
    setActionBody("");
    toast.success("Action recorded");
    await openCase(detail.id);
  };

  const escalate = async () => {
    if (!detail) return;
    const reason = window.prompt("Reason for escalating to Madrasti?");
    if (!reason?.trim()) return;
    const res = await fetch(`${API_BASE}/modules/ops/safeguarding/${detail.id}/escalate`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Escalate failed");
    toast.success("Escalated");
    await load();
    await openCase(detail.id);
  };

  const saveOfficer = async (payload: typeof officerForm) => {
    if (!payload.full_name.trim() || !payload.email.trim()) throw new Error("Name and email are required");
    if (!payload.confirmed) throw new Error("Confirm safeguarding responsibilities first");
    const res = await fetch(
      `${API_BASE}/modules/ops/safeguarding/officers?scope=${scope === "admin" ? "platform" : "school"}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) throw new Error((await res.json()).detail || "Could not save officer");
    toast.success("You can now open safeguarding cases");
    await loadMeta();
    await load();
    setTab("cases");
  };

  const appointMe = async () => {
    setAppointing(true);
    try {
      const me = await apiMe();
      if (!me) throw new Error("Sign in again");
      await saveOfficer({
        role: "dsl",
        full_name: me.full_name || officerForm.full_name,
        position: officerTitle,
        email: me.email,
        phone: officerForm.phone,
        confirmed: true,
        link_current_user: true,
      });
    } finally {
      setAppointing(false);
    }
  };

  const lockedPanel = (
    <div className="space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="text-lg font-semibold">Open the case desk</h2>
      <p className="text-sm text-muted-foreground">
        {scope === "admin"
          ? "This page is the Madrasti safeguarding desk. Ordinary platform admin logins cannot read case files until you appoint yourself (or another person) as the Madrasti safeguarding lead. That is intentional — it keeps children’s records off general admin accounts."
          : "School administrators appoint a designated safeguarding lead. Case files then open for that linked login, not for every staff member."}
      </p>
      <Button disabled={appointing} onClick={() => void appointMe().catch((e) => toast.error(String(e)))}>
        {appointing ? "Appointing…" : `Appoint me as ${officerTitle}`}
      </Button>
      <p className="text-xs text-muted-foreground">Or fill the Officers tab if the lead is someone else.</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{scope === "admin" ? "Madrasti safeguarding desk" : "School safeguarding desk"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canManage
              ? "Open a case to read the report, add notes, record actions, assign an officer, or close it."
              : "Appoint a safeguarding lead with a linked login to read and work cases."}
          </p>
          {stats && canManage ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {stats.open ?? 0} open · {stats.total ?? 0} total
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuide(true)} />
          <Button variant={tab === "cases" ? "default" : "outline"} onClick={() => setTab("cases")}>
            Cases
          </Button>
          <Button variant={tab === "report" ? "default" : "outline"} onClick={() => setTab("report")}>
            Report
          </Button>
          <Button variant={tab === "officers" ? "default" : "outline"} onClick={() => setTab("officers")}>
            Officers
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void load().catch((e) => toast.error(String(e)));
              void loadMeta();
            }}
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {meta && meta.school_safeguarding_ready === false && scope === "school" ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          Appoint a Designated Safeguarding Lead and confirm their details. Reporting stays available.
        </div>
      ) : null}

      {tab === "report" ? <ReportSafetyConcern /> : null}

      {tab === "officers" ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {scope === "admin"
              ? "Appoint the Madrasti safeguarding lead (and optional deputy). Use “Appoint me” if you will work the cases yourself."
              : "Appoint the school designated safeguarding lead. Case files stay with those linked accounts."}
          </p>
          <Button variant="secondary" disabled={appointing} onClick={() => void appointMe().catch((e) => toast.error(String(e)))}>
            {appointing ? "Appointing…" : `Appoint me as ${officerTitle}`}
          </Button>
          <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
            <select className="rounded-md border px-3 py-2 text-sm" value={officerForm.role} onChange={(e) => setOfficerForm({ ...officerForm, role: e.target.value })}>
              <option value="dsl">Designated Safeguarding Lead</option>
              <option value="deputy">Deputy</option>
            </select>
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Full name" value={officerForm.full_name} onChange={(e) => setOfficerForm({ ...officerForm, full_name: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Position" value={officerForm.position} onChange={(e) => setOfficerForm({ ...officerForm, position: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Email (same as their Madrasti login)" value={officerForm.email} onChange={(e) => setOfficerForm({ ...officerForm, email: e.target.value })} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Telephone" value={officerForm.phone} onChange={(e) => setOfficerForm({ ...officerForm, phone: e.target.value })} />
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              Confirm safeguarding responsibilities
              <Switch checked={officerForm.confirmed} onCheckedChange={(v) => setOfficerForm({ ...officerForm, confirmed: v })} />
            </label>
            <label className="flex items-center justify-between rounded-md border px-3 py-2 text-sm md:col-span-2">
              Link my signed-in account so I can open cases
              <Switch checked={officerForm.link_current_user} onCheckedChange={(v) => setOfficerForm({ ...officerForm, link_current_user: v })} />
            </label>
            <Button className="md:col-span-2" onClick={() => void saveOfficer(officerForm).catch((e) => toast.error(String(e)))}>
              Save officer
            </Button>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-start">Role</th>
                  <th className="px-3 py-2 text-start">Name</th>
                  <th className="px-3 py-2 text-start">Email</th>
                  <th className="px-3 py-2 text-start">Login linked</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="px-3 py-2">{o.role}</td>
                    <td className="px-3 py-2">{o.full_name}</td>
                    <td className="px-3 py-2">{o.email}</td>
                    <td className="px-3 py-2">{o.user_id && o.confirmed && o.is_active ? "Yes — can open cases" : "No — cannot open cases yet"}</td>
                  </tr>
                ))}
                {!officers.length ? (
                  <tr>
                    <td className="px-3 py-6 text-center text-muted-foreground" colSpan={4}>
                      No officers appointed yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "cases" ? (
        !canManage ? (
          lockedPanel
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              <select className="rounded-md border px-3 py-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">All statuses</option>
                {["New", "Under Review", "Action Required", "Monitoring", "Escalated", "Closed"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select className="rounded-md border px-3 py-2 text-sm" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="">All severity</option>
                {["Low", "Medium", "High", "Critical"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="overflow-x-auto rounded-2xl border bg-card">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Ref</th>
                      {scope === "admin" && <th className="px-3 py-2">School</th>}
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Severity</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.id}
                        className={`cursor-pointer border-b last:border-0 hover:bg-muted/40 ${detail?.id === r.id ? "bg-muted/50" : ""}`}
                        onClick={() => void openCase(r.id).catch((e) => toast.error(String(e)))}
                      >
                        <td className="px-3 py-2 font-medium">{r.ref_code}</td>
                        {scope === "admin" && <td className="px-3 py-2">{r.school_name || "Platform"}</td>}
                        <td className="px-3 py-2">{r.category_label || r.category}</td>
                        <td className="px-3 py-2">{r.severity}</td>
                        <td className="px-3 py-2">{r.status}</td>
                      </tr>
                    ))}
                    {!rows.length ? (
                      <tr>
                        <td className="px-3 py-8 text-center text-muted-foreground" colSpan={scope === "admin" ? 5 : 4}>
                          No cases in this view yet. New reports appear here after they are routed to Madrasti or escalated by a school.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                {!detail ? (
                  <p className="text-sm text-muted-foreground">Select a case on the left to read it and record your response.</p>
                ) : (
                  <div className="space-y-3 text-sm">
                    <div className="font-mono text-xs">{detail.ref_code}</div>
                    <div className="text-lg font-semibold">{detail.student_name || detail.reported_by || "Case"}</div>
                    <p className="whitespace-pre-wrap">{detail.summary}</p>
                    <p className="text-muted-foreground">
                      {detail.category_label} · {detail.severity} · {detail.status}
                      {detail.reported_by ? ` · reported by ${detail.reported_by}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {["Under Review", "Action Required", "Monitoring"].map((s) => (
                        <Button key={s} size="sm" variant="outline" onClick={() => void patch(detail.id, { status: s }).catch((e) => toast.error(String(e)))}>
                          {s}
                        </Button>
                      ))}
                      {officers.some((o) => o.user_id) ? (
                        <select
                          className="rounded-md border px-3 py-1 text-sm"
                          value={detail.assigned_officer_user_id || ""}
                          onChange={(e) =>
                            void patch(detail.id, {
                              assigned_officer_user_id: e.target.value ? Number(e.target.value) : null,
                            }).catch((err) => toast.error(String(err)))
                          }
                        >
                          <option value="">Assign officer</option>
                          {officers
                            .filter((o) => o.user_id && o.is_active)
                            .map((o) => (
                              <option key={o.id} value={o.user_id!}>
                                {o.full_name} ({o.role})
                              </option>
                            ))}
                        </select>
                      ) : null}
                      {scope === "school" ? (
                        <Button size="sm" variant="outline" onClick={() => void escalate().catch((e) => toast.error(String(e)))}>
                          Escalate to Madrasti
                        </Button>
                      ) : null}
                    </div>
                    <textarea className="min-h-[80px] w-full rounded-md border px-3 py-2" placeholder="Confidential note (internal — not sent to the reporter)" value={note} onChange={(e) => setNote(e.target.value)} />
                    <Button size="sm" onClick={() => void addNote().catch((e) => toast.error(String(e)))}>
                      <Plus className="h-4 w-4" /> Save note
                    </Button>
                    <textarea className="min-h-[80px] w-full rounded-md border px-3 py-2" placeholder="Record the action you took (contact, follow-up, decision)" value={actionBody} onChange={(e) => setActionBody(e.target.value)} />
                    <Button size="sm" variant="outline" onClick={() => void addAction().catch((e) => toast.error(String(e)))}>
                      Record action
                    </Button>
                    <input className="w-full rounded-md border px-3 py-2" placeholder="External referral (authority / date)" value={detail.external_referral || ""} onChange={(e) => setDetail({ ...detail, external_referral: e.target.value })} />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void patch(detail.id, { external_referral: detail.external_referral }).catch((e) => toast.error(String(e)))}
                    >
                      Save referral
                    </Button>
                    <input className="w-full rounded-md border px-3 py-2" placeholder="Closure or reopen reason (required)" value={closeReason} onChange={(e) => setCloseReason(e.target.value)} />
                    {detail.status !== "Closed" ? (
                      <Button size="sm" variant="ghost" onClick={() => void patch(detail.id, { status: "Closed", closure_reason: closeReason }).catch((e) => toast.error(String(e)))}>
                        Close case
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => void patch(detail.id, { status: "Under Review", reopen_reason: closeReason }).catch((e) => toast.error(String(e)))}>
                        Reopen
                      </Button>
                    )}
                    <div>
                      <div className="text-xs font-semibold uppercase text-muted-foreground">History</div>
                      <ul className="mt-1 space-y-1">
                        {(detail.notes || []).map((n) => (
                          <li key={`n${n.id}`}>Note · {n.body}</li>
                        ))}
                        {(detail.actions || []).map((a) => (
                          <li key={`a${a.id}`}>
                            {a.action_type} · {a.body}
                          </li>
                        ))}
                        {(detail.history || []).map((h) => (
                          <li key={`h${h.id}`} className="text-muted-foreground">
                            {h.action} {h.detail ? `· ${h.detail}` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )
      ) : null}

      <GuideDrawer open={guide} onOpenChange={setGuide} title="Safeguarding">
        <p>Click Appoint me as Madrasti safeguarding lead (admin) or school designated safeguarding lead (school), then open Cases. Click a row to read the report. Use notes and Record action for your response. Notes are internal and are not emailed to the reporter.</p>
        <p>School DSLs handle their students and staff. Madrasti handles independent tutors, self-study, escalations, and reports about school officers or management.</p>
        <p>If a child is in immediate danger, call emergency services. Madrasti is not an emergency service.</p>
      </GuideDrawer>
    </div>
  );
}
