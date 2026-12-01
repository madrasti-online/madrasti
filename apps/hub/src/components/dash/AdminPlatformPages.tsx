import { useEffect, useState } from "react";
import { BadgeCheck, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { AdminApprovals } from "@/components/dash/AdminApprovals";

export type AdminExtraPage =
  | "subscriptions"
  | "tutorVerification"
  | "onlineOps"
  | "risk"
  | "apiOps";

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function AdminPlatformPages({ page }: { page: AdminExtraPage }) {
  if (page === "tutorVerification") return <TutorVerificationPage />;
  if (page === "subscriptions") return <SubscriptionsPage />;
  if (page === "onlineOps") return <OnlineClassesPage />;
  if (page === "risk") return <RiskPage />;
  return <IntegrationsPage />;
}

function TutorVerificationPage() {
  const [tutors, setTutors] = useState<Record<string, unknown>[]>([]);
  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/tutors?limit=200`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setTutors((await res.json()) as Record<string, unknown>[]);
  };
  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const verify = async (id: number, verified: boolean) => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/tutors/${id}/verify?verified=${verified}`, {
      method: "PATCH",
      headers: headers(),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Failed");
    toast.success(verified ? "Tutor verified" : "Verification removed");
    await load();
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">Tutor verification</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Approve new applications below, then verify listed tutor profiles.
        </p>
      </div>
      <AdminApprovals />
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Listed tutors</h2>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Tutor</th>
                <th className="px-3 py-2">Subjects</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tutors.map((t) => (
                <tr key={String(t.id)} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2 font-medium">
                      <BadgeCheck className={`h-4 w-4 ${t.is_verified ? "text-emerald-500" : "text-muted-foreground/30"}`} />
                      {String(t.display_name)}
                    </div>
                  </td>
                  <td className="px-3 py-2">{String(t.subjects || "—")}</td>
                  <td className="px-3 py-2 text-xs">{t.is_verified ? "Verified" : "Unverified"}{t.is_listed ? " · Listed" : " · Hidden"}</td>
                  <td className="px-3 py-2">
                    <Button size="sm" variant="outline" onClick={() => void verify(Number(t.id), !t.is_verified).catch((e) => toast.error(String(e)))}>
                      {t.is_verified ? "Unverify" : "Verify"}
                    </Button>
                  </td>
                </tr>
              ))}
              {!tutors.length && (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">No tutors yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

type OptCat = { code: string; label: string; group: string };
type Pkg = {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  price_gbp: number;
  billing_period: string;
  max_students?: number | null;
  max_staff?: number | null;
  options: string[];
  option_labels: string[];
  is_active: boolean;
  sort_order: number;
};

function SubscriptionsPage() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [schools, setSchools] = useState<{ id: number; name: string }[]>([]);
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [catalog, setCatalog] = useState<OptCat[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pkgForm, setPkgForm] = useState({
    code: "",
    name: "",
    description: "",
    price_gbp: "0",
    billing_period: "monthly",
    max_students: "50",
    max_staff: "",
    options: [] as string[],
    is_active: true,
    sort_order: "100",
  });
  const [assign, setAssign] = useState({ organisation_id: "", package_id: "", status: "Active" });

  const load = async () => {
    const [sRes, oRes, pRes, cRes] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/admin/subscriptions`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/schools?limit=200`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/packages`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/package-options`, { headers: headers() }),
    ]);
    if (!sRes.ok) throw new Error(`Subscriptions failed (${sRes.status})`);
    if (!oRes.ok) throw new Error(`Schools failed (${oRes.status})`);
    if (!pRes.ok) throw new Error(`Packages failed (${pRes.status})`);
    if (!cRes.ok) throw new Error(`Options failed (${cRes.status})`);
    setRows((await sRes.json()) as Record<string, unknown>[]);
    const orgs = (await oRes.json()) as { id: number; name: string }[];
    setSchools(orgs.map((o) => ({ id: o.id, name: o.name })));
    setPackages((await pRes.json()) as Pkg[]);
    setCatalog((await cRes.json()) as OptCat[]);
    if (!assign.organisation_id && orgs[0]) setAssign((f) => ({ ...f, organisation_id: String(orgs[0].id) }));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const toggleOpt = (code: string) => {
    setPkgForm((f) => ({
      ...f,
      options: f.options.includes(code) ? f.options.filter((c) => c !== code) : [...f.options, code],
    }));
  };

  const resetPkgForm = () => {
    setEditingId(null);
    setPkgForm({
      code: "",
      name: "",
      description: "",
      price_gbp: "0",
      billing_period: "monthly",
      max_students: "50",
      max_staff: "",
      options: [],
      is_active: true,
      sort_order: "100",
    });
  };

  const openCreateDrawer = () => {
    resetPkgForm();
    setDrawerOpen(true);
  };

  const editPkg = (p: Pkg) => {
    setEditingId(p.id);
    setPkgForm({
      code: p.code,
      name: p.name,
      description: p.description || "",
      price_gbp: String(p.price_gbp),
      billing_period: p.billing_period,
      max_students: p.max_students != null ? String(p.max_students) : "",
      max_staff: p.max_staff != null ? String(p.max_staff) : "",
      options: [...p.options],
      is_active: p.is_active,
      sort_order: String(p.sort_order),
    });
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    resetPkgForm();
  };

  const savePackage = async () => {
    if (!pkgForm.name.trim() || !pkgForm.code.trim()) {
      toast.error("Name and code required");
      return;
    }
    const body = {
      code: pkgForm.code,
      name: pkgForm.name,
      description: pkgForm.description || null,
      price_gbp: Number(pkgForm.price_gbp || 0),
      billing_period: pkgForm.billing_period,
      max_students: pkgForm.max_students === "" ? null : Number(pkgForm.max_students),
      max_staff: pkgForm.max_staff === "" ? null : Number(pkgForm.max_staff),
      options: pkgForm.options,
      is_active: pkgForm.is_active,
      sort_order: Number(pkgForm.sort_order || 100),
    };
    const res = await fetch(
      editingId != null ? `${API_BASE}/modules/ops/admin/packages/${editingId}` : `${API_BASE}/modules/ops/admin/packages`,
      {
        method: editingId != null ? "PATCH" : "POST",
        headers: headers(),
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) throw new Error((await res.json()).detail || "Save package failed");
    toast.success(editingId != null ? "Package updated" : "Package created");
    closeDrawer();
    await load();
  };

  const deletePackage = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/packages/${id}`, { method: "DELETE", headers: headers() });
    if (!res.ok && res.status !== 204) throw new Error("Delete failed");
    toast.success("Package deleted");
    if (editingId === id) closeDrawer();
    await load();
  };

  const assignPackage = async () => {
    if (!assign.organisation_id || !assign.package_id) {
      toast.error("Pick school and package");
      return;
    }
    const res = await fetch(`${API_BASE}/modules/ops/admin/subscriptions`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        organisation_id: Number(assign.organisation_id),
        package_id: Number(assign.package_id),
        status: assign.status,
      }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Assign failed");
    toast.success("Package assigned to school");
    await load();
  };

  const groups = Array.from(new Set(catalog.map((c) => c.group)));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Subscriptions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create packages in the drawer, toggle options, then assign to schools.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button onClick={openCreateDrawer}>
            <Plus className="h-4 w-4" /> Create package
          </Button>
        </div>
      </div>

      <Sheet
        open={drawerOpen}
        onOpenChange={(open) => {
          if (!open) closeDrawer();
          else setDrawerOpen(true);
        }}
      >
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="pb-4 text-start">
            <SheetTitle>{editingId != null ? "Edit package" : "Create package"}</SheetTitle>
            <SheetDescription>
              Set price, seats, and turn options on/off. Save to use when assigning schools.
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-4 pb-6">
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Code (free_listing)" value={pkgForm.code} onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value })} disabled={editingId != null} />
            <input className="rounded-md border px-3 py-2 text-sm" placeholder="Name (Free listing)" value={pkgForm.name} onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })} />
            <textarea className="rounded-md border px-3 py-2 text-sm" rows={2} placeholder="Description" value={pkgForm.description} onChange={(e) => setPkgForm({ ...pkgForm, description: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className="rounded-md border px-3 py-2 text-sm" placeholder="Price £" value={pkgForm.price_gbp} onChange={(e) => setPkgForm({ ...pkgForm, price_gbp: e.target.value })} />
              <select className="rounded-md border px-3 py-2 text-sm" value={pkgForm.billing_period} onChange={(e) => setPkgForm({ ...pkgForm, billing_period: e.target.value })}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="one_time">One-time</option>
              </select>
              <input className="rounded-md border px-3 py-2 text-sm" placeholder="Max students (blank = ∞)" value={pkgForm.max_students} onChange={(e) => setPkgForm({ ...pkgForm, max_students: e.target.value })} />
              <input className="rounded-md border px-3 py-2 text-sm" placeholder="Max staff (optional)" value={pkgForm.max_staff} onChange={(e) => setPkgForm({ ...pkgForm, max_staff: e.target.value })} />
            </div>
            <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
              <span>Active</span>
              <Switch checked={pkgForm.is_active} onCheckedChange={(v) => setPkgForm({ ...pkgForm, is_active: v })} />
            </label>
            <div className="space-y-4">
              <div className="text-sm font-semibold">Package options</div>
              {groups.map((g) => (
                <div key={g} className="space-y-2">
                  <div className="text-xs font-bold uppercase text-muted-foreground">{g}</div>
                  {catalog.filter((c) => c.group === g).map((c) => (
                    <label key={c.code} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
                      <span>{c.label}</span>
                      <Switch checked={pkgForm.options.includes(c.code)} onCheckedChange={() => toggleOpt(c.code)} />
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <div className="sticky bottom-0 flex gap-2 border-t bg-background pt-4">
              <Button className="flex-1" onClick={() => void savePackage().catch((e) => toast.error(String(e)))}>
                {editingId != null ? "Update package" : "Create package"}
              </Button>
              <Button variant="outline" onClick={closeDrawer}>Cancel</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Packages</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Package</th>
                <th className="px-3 py-2">Price</th>
                <th className="px-3 py-2">Seats</th>
                <th className="px-3 py-2">Options</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {packages.map((p) => (
                <tr key={p.id} className="border-b last:border-0 align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.code}{p.is_active ? "" : " · inactive"}</div>
                  </td>
                  <td className="px-3 py-2">£{Number(p.price_gbp).toFixed(2)} / {p.billing_period}</td>
                  <td className="px-3 py-2">{p.max_students != null ? p.max_students : "Unlimited"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{p.option_labels.join(", ") || "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="outline" onClick={() => editPkg(p)}>Edit</Button>
                      <Button size="sm" variant="ghost" onClick={() => void deletePackage(p.id).catch((e) => toast.error(String(e)))}>Delete</Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!packages.length && (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No packages yet — use Create package.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">Assign package to school</h2>
        <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-4">
          <select className="rounded-md border px-3 py-2 text-sm" value={assign.organisation_id} onChange={(e) => setAssign({ ...assign, organisation_id: e.target.value })}>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select className="rounded-md border px-3 py-2 text-sm" value={assign.package_id} onChange={(e) => setAssign({ ...assign, package_id: e.target.value })}>
            <option value="">Select package…</option>
            {packages.filter((p) => p.is_active).map((p) => (
              <option key={p.id} value={p.id}>{p.name} (£{Number(p.price_gbp).toFixed(0)})</option>
            ))}
          </select>
          <select className="rounded-md border px-3 py-2 text-sm" value={assign.status} onChange={(e) => setAssign({ ...assign, status: e.target.value })}>
            <option>Active</option>
            <option>Trial</option>
            <option>Past due</option>
            <option>Cancelled</option>
          </select>
          <Button onClick={() => void assignPackage().catch((e) => toast.error(String(e)))}><Plus className="h-4 w-4" /> Assign</Button>
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">School</th>
                <th className="px-3 py-2">Package</th>
                <th className="px-3 py-2">Amount</th>
                <th className="px-3 py-2">Seats</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={String(r.id)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{String(r.school_name)}</td>
                  <td className="px-3 py-2">{String(r.package_name || r.plan)}</td>
                  <td className="px-3 py-2">£{Number(r.amount_gbp).toFixed(2)}</td>
                  <td className="px-3 py-2">{r.max_students != null ? String(r.max_students) : "—"}</td>
                  <td className="px-3 py-2">{String(r.status)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No school subscriptions yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function OnlineClassesPage() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/online-classes`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Record<string, unknown>[]);
  };
  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Online classes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live and scheduled classroom sessions across the platform.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Class</th>
              <th className="px-3 py-2">School</th>
              <th className="px-3 py-2">Participants</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <div className="font-medium">{String(r.title)}</div>
                  <div className="text-xs text-muted-foreground">{String(r.room_name)}</div>
                </td>
                <td className="px-3 py-2">{String(r.school_name || "—")}</td>
                <td className="px-3 py-2">{String(r.participants)}</td>
                <td className="px-3 py-2">{String(r.status)}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">No sessions yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RiskPage() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [form, setForm] = useState({ signal: "", account_ref: "", score: "70", status: "Open", notes: "" });
  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/risk`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Record<string, unknown>[]);
  };
  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const create = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/risk`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ ...form, score: Number(form.score || 0), notes: form.notes || null }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Create failed");
    toast.success("Risk flag logged");
    setForm({ signal: "", account_ref: "", score: "70", status: "Open", notes: "" });
    await load();
  };

  const setStatus = async (id: number, status: string, row: Record<string, unknown>) => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/risk/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({
        signal: row.signal,
        account_ref: row.account_ref,
        score: row.score,
        notes: row.notes,
        status,
      }),
    });
    if (!res.ok) throw new Error("Update failed");
    toast.success(status);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Risk & trust</h1>
          <p className="mt-1 text-sm text-muted-foreground">Track suspicious accounts, payment abuse, and trust signals.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>
      <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Signal" value={form.signal} onChange={(e) => setForm({ ...form, signal: e.target.value })} />
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Account ref" value={form.account_ref} onChange={(e) => setForm({ ...form, account_ref: e.target.value })} />
        <input className="rounded-md border px-3 py-2 text-sm" placeholder="Score 0–100" value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })} />
        <select className="rounded-md border px-3 py-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option>Open</option>
          <option>Investigating</option>
          <option>Resolved</option>
        </select>
        <textarea className="rounded-md border px-3 py-2 text-sm md:col-span-2" rows={2} placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <Button className="md:col-span-2" disabled={!form.signal || !form.account_ref} onClick={() => void create().catch((e) => toast.error(String(e)))}>
          <Plus className="h-4 w-4" /> Log signal
        </Button>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Signal</th>
              <th className="px-3 py-2">Account</th>
              <th className="px-3 py-2">Score</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{String(r.signal)}</td>
                <td className="px-3 py-2">{String(r.account_ref)}</td>
                <td className="px-3 py-2">{String(r.score)}</td>
                <td className="px-3 py-2">{String(r.status)}</td>
                <td className="px-3 py-2 space-x-1">
                  {r.status !== "Investigating" && (
                    <Button size="sm" variant="outline" onClick={() => void setStatus(Number(r.id), "Investigating", r).catch((e) => toast.error(String(e)))}>Investigate</Button>
                  )}
                  {r.status !== "Resolved" && (
                    <Button size="sm" variant="ghost" onClick={() => void setStatus(Number(r.id), "Resolved", r).catch((e) => toast.error(String(e)))}>Resolve</Button>
                  )}
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No risk flags yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function IntegrationsPage() {
  const [data, setData] = useState<{
    payments?: { id: string; label: string; configured: boolean }[];
    oauth?: { id: string; label: string; configured: boolean }[];
    livekit?: { enabled: boolean; url: string };
    api?: { environment: string; hub_public_url: string; api_public_url: string };
  } | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/admin/integrations`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setData(await res.json());
  };
  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">API & integrations</h1>
          <p className="mt-1 text-sm text-muted-foreground">Payments, social login, LiveKit, and public URLs.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>
      {!data ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Payments</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {(data.payments || []).map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>{p.label}</span>
                  <span className={p.configured ? "text-emerald-600" : "text-amber-600"}>{p.configured ? "OK" : "Not set"}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Social login</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {(data.oauth || []).map((p) => (
                <li key={p.id} className="flex justify-between gap-2">
                  <span>{p.label}</span>
                  <span className={p.configured ? "text-emerald-600" : "text-amber-600"}>{p.configured ? "Enabled" : "Off"}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">LiveKit</h2>
            <p className="mt-2 text-sm">{data.livekit?.enabled ? "Enabled" : "Disabled"}</p>
            <p className="mt-1 break-all text-xs text-muted-foreground">{data.livekit?.url}</p>
          </section>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">API</h2>
            <p className="mt-2 text-sm">Environment: {data.api?.environment}</p>
            <p className="mt-1 break-all text-xs text-muted-foreground">Hub: {data.api?.hub_public_url}</p>
            <p className="mt-1 break-all text-xs text-muted-foreground">API: {data.api?.api_public_url}</p>
          </section>
        </div>
      )}
    </div>
  );
}
