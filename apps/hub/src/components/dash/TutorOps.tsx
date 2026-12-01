import { useEffect, useMemo, useState } from "react";
import {
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Search,
  Eye,
  Send,
  Calendar,
  Clock,
  Users,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Page = "classes" | "bookings" | "students" | "profile" | "availability" | "profit";

type StudentRow = {
  id: string;
  student_name: string;
  parent_email: string;
  offering?: string;
  status?: string;
  classes?: string[];
  confirmed?: number;
  pending?: number;
  present?: number;
  absent?: number;
  late?: number;
  notes?: string[];
  bookings?: Record<string, unknown>[];
  meetings?: Record<string, unknown>[];
  homework?: Record<string, unknown>[];
  attendance?: Record<string, unknown>[];
  progress?: Record<string, unknown>[];
};

type ClassDetail = {
  id: number;
  title: string;
  level?: string | null;
  mode?: string;
  price_gbp?: number | null;
  capacity?: number | null;
  schedule?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  days_of_week?: string | null;
  notes?: string | null;
  status?: string;
  students?: number;
  confirmed?: number;
  pending?: number;
  students_list?: Record<string, unknown>[];
  bookings?: Record<string, unknown>[];
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function TutorOps({ page }: { page: Page }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profit, setProfit] = useState<Record<string, unknown> | null>(null);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<StudentRow | null>(null);
  const [classOpen, setClassOpen] = useState<ClassDetail | null>(null);
  const [notify, setNotify] = useState({ title: "", message: "", kind: "cancelled" });
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "homework" | "booking"; id: number; label: string } | null>(null);
  const [form, setForm] = useState({
    title: "",
    level: "",
    mode: "online",
    price_gbp: "",
    capacity: "",
    schedule: "",
    start_time: "",
    end_time: "",
    days_of_week: "",
    notes: "",
    status: "Live",
  });
  const [profileForm, setProfileForm] = useState({
    display_name: "",
    subjects: "",
    city: "",
    country_code: "GB",
    currency: "gbp",
    rate_from_gbp: "",
    bio: "",
    availability_note: "",
    is_listed: true,
  });

  const load = async () => {
    if (page === "profit") {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profit`, { headers: headers() });
      if (!res.ok) throw new Error(`Profit failed (${res.status})`);
      setProfit((await res.json()) as Record<string, unknown>);
      return;
    }
    if (page === "profile" || page === "availability") {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers: headers() });
      if (!res.ok) throw new Error(`Profile failed (${res.status})`);
      const p = (await res.json()) as Record<string, unknown>;
      setProfile(p);
      setProfileForm({
        display_name: String(p.display_name || ""),
        subjects: String(p.subjects || ""),
        city: String(p.city || ""),
        country_code: String(p.country_code || "GB"),
        currency: String(p.currency || "gbp").toLowerCase(),
        rate_from_gbp: p.rate_from_gbp != null ? String(p.rate_from_gbp) : "",
        bio: String(p.bio || ""),
        availability_note: String(p.availability_note || ""),
        is_listed: Boolean(p.is_listed),
      });
      return;
    }
    const path =
      page === "classes"
        ? "/modules/ops/tutor/offerings"
        : page === "bookings"
          ? "/modules/ops/tutor/bookings"
          : "/modules/ops/tutor/students";
    const res = await fetch(`${API_BASE}${path}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    const data = (await res.json()) as Record<string, unknown>[];
    setRows(data);
    if (page === "students" && selected) {
      const next = data.find((r) => String(r.id) === String(selected.id));
      if (next) setSelected(next as StudentRow);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  const students = useMemo(() => {
    if (page !== "students") return [] as StudentRow[];
    const q = search.trim().toLowerCase();
    const list = rows as StudentRow[];
    if (!q) return list;
    return list.filter(
      (s) =>
        String(s.student_name || "").toLowerCase().includes(q) ||
        String(s.parent_email || "").toLowerCase().includes(q) ||
        (s.classes || []).some((c) => c.toLowerCase().includes(q)),
    );
  }, [page, rows, search]);

  const saveProfile = async () => {
    try {
      const body: Record<string, unknown> = {
        display_name: profileForm.display_name,
        subjects: profileForm.subjects,
        city: profileForm.city,
        country_code: profileForm.country_code,
        currency: profileForm.currency,
        bio: profileForm.bio,
        availability_note: profileForm.availability_note,
        is_listed: profileForm.is_listed,
      };
      if (profileForm.rate_from_gbp) body.rate_from_gbp = Number(profileForm.rate_from_gbp);
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Save failed");
      toast.success("Profile saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    }
  };

  const createOffering = async () => {
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: form.title,
          level: form.level || null,
          mode: form.mode,
          price_gbp: form.price_gbp ? Number(form.price_gbp) : null,
          capacity: form.capacity ? Number(form.capacity) : null,
          schedule: form.schedule || null,
          start_time: form.start_time || null,
          end_time: form.end_time || null,
          days_of_week: form.days_of_week || null,
          notes: form.notes || null,
          status: form.status,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Create failed");
      toast.success("Class created");
      setForm({
        title: "",
        level: "",
        mode: "online",
        price_gbp: "",
        capacity: "",
        schedule: "",
        start_time: "",
        end_time: "",
        days_of_week: "",
        notes: "",
        status: "Live",
      });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    }
  };

  const removeOffering = async (id: number) => {
    const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${id}`, { method: "DELETE", headers: headers() });
    if (!res.ok && res.status !== 204) throw new Error("Delete failed");
    toast.success("Removed");
    if (classOpen?.id === id) setClassOpen(null);
    await load();
  };

  const openClass = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${id}`, { headers: headers() });
      if (!res.ok) throw new Error((await res.json()).detail || "Load failed");
      const data = (await res.json()) as ClassDetail;
      setClassOpen(data);
      setNotify({
        title: `Update: ${data.title}`,
        message: "",
        kind: "cancelled",
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
    }
  };

  const sendClassNotify = async () => {
    if (!classOpen) return;
    if (!notify.title.trim() || !notify.message.trim()) {
      toast.error("Add a title and message");
      return;
    }
    setNotifyBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/offerings/${classOpen.id}/notify`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: notify.title.trim(),
          message: notify.message.trim(),
          kind: notify.kind,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Send failed");
      toast.success(`Sent to ${String((data as { sent?: number }).sent ?? 0)} parent(s)`);
      setNotify((n) => ({ ...n, message: "" }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setNotifyBusy(false);
    }
  };

  const setBookingStatus = async (id: number, status: string) => {
    const res = await fetch(`${API_BASE}/modules/ops/tutor/bookings/${id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) throw new Error((await res.json()).detail || "Update failed");
    toast.success(status);
    await load();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const path =
        deleteTarget.kind === "homework"
          ? `${API_BASE}/modules/learning/homework/submissions/${deleteTarget.id}`
          : `${API_BASE}/modules/ops/tutor/bookings/${deleteTarget.id}`;
      const res = await fetch(path, { method: "DELETE", headers: headers() });
      if (!res.ok && res.status !== 204) throw new Error("Delete failed");
      toast.success("Deleted");
      setDeleteTarget(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
    }
  };

  if (page === "profile" || page === "availability") {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold">{page === "profile" ? "Public profile" : "Availability"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "profile" ? "Shown on your public tutor page." : "Hours and notes parents can see."}
            {profile?.slug ? ` · /tutors/${String(profile.slug)}` : ""}
          </p>
        </div>
        <div className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
          {page === "profile" ? (
            <>
              <label className="text-sm">Display name<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.display_name} onChange={(e) => setProfileForm({ ...profileForm, display_name: e.target.value })} /></label>
              <label className="text-sm">Subjects<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.subjects} onChange={(e) => setProfileForm({ ...profileForm, subjects: e.target.value })} /></label>
              <label className="text-sm">City<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.city} onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })} /></label>
              <label className="text-sm">
                Currency
                <select className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.currency} onChange={(e) => setProfileForm({ ...profileForm, currency: e.target.value })}>
                  {["usd", "cad", "eur", "gbp", "sek", "nok"].map((c) => (
                    <option key={c} value={c}>{c.toUpperCase()}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm">Rate from<input className="mt-1 w-full rounded-md border px-3 py-2" value={profileForm.rate_from_gbp} onChange={(e) => setProfileForm({ ...profileForm, rate_from_gbp: e.target.value })} /></label>
              <label className="text-sm md:col-span-2">Bio<textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={4} value={profileForm.bio} onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })} /></label>
              <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
                <span>Listed in public directory</span>
                <Switch checked={profileForm.is_listed} onCheckedChange={(v) => setProfileForm({ ...profileForm, is_listed: v })} />
              </label>
            </>
          ) : (
            <label className="text-sm md:col-span-2">
              Availability notes
              <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={5} placeholder="Mon–Thu 4–9pm · Sat mornings" value={profileForm.availability_note} onChange={(e) => setProfileForm({ ...profileForm, availability_note: e.target.value })} />
            </label>
          )}
        </div>
        <Button onClick={() => void saveProfile()}><Save className="h-4 w-4" /> Save</Button>
      </div>
    );
  }

  if (page === "profit") {
    const by = Array.isArray(profit?.by_offering) ? (profit.by_offering as Record<string, unknown>[]) : [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Profit</h1>
            <p className="mt-1 text-sm text-muted-foreground">Estimated from confirmed bookings (payouts later).</p>
          </div>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Estimated total</div>
            <div className="mt-1 text-2xl font-bold">
              {String(profit?.currency || "GBP")} {Number(profit?.estimated_total || 0).toFixed(2)}
            </div>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Confirmed</div>
            <div className="mt-1 text-2xl font-bold">{String(profit?.confirmed_bookings ?? 0)}</div>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <div className="text-xs uppercase text-muted-foreground">Pending</div>
            <div className="mt-1 text-2xl font-bold">{String(profit?.pending_bookings ?? 0)}</div>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Confirmed</th>
                <th className="px-3 py-2">Amount</th>
              </tr>
            </thead>
            <tbody>
              {by.map((r) => (
                <tr key={String(r.title)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{String(r.title)}</td>
                  <td className="px-3 py-2">{String(r.confirmed)}</td>
                  <td className="px-3 py-2">{Number(r.amount || 0).toFixed(2)}</td>
                </tr>
              ))}
              {!by.length && (
                <tr>
                  <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                    No confirmed bookings yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (page === "students") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Students</h1>
            <p className="mt-1 text-sm text-muted-foreground">Search, open details, manage homework.</p>
          </div>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className="w-full rounded-2xl border bg-card py-2.5 pe-3 ps-9 text-sm shadow-sm"
            placeholder="Search student, parent email, or class…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Parent</th>
                <th className="px-3 py-2">Classes</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {students.map((r) => (
                <tr key={String(r.id)} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.student_name}</td>
                  <td className="px-3 py-2">{r.parent_email}</td>
                  <td className="px-3 py-2">{(r.classes || [r.offering]).filter(Boolean).join(", ") || "—"}</td>
                  <td className="px-3 py-2">{r.status || "—"}</td>
                  <td className="px-3 py-2 text-end">
                    <Button size="sm" variant="outline" onClick={() => setSelected(r)}>
                      <Eye className="h-3.5 w-3.5" /> Open
                    </Button>
                  </td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td className="px-3 py-8 text-center text-muted-foreground" colSpan={5}>
                    {search ? "No students match your search." : "No students yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
          <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-4 sm:max-w-xl">
            {selected && (
              <>
                <SheetHeader className="space-y-1 text-start">
                  <SheetTitle className="text-xl">{selected.student_name}</SheetTitle>
                  <p className="text-sm text-muted-foreground">{selected.parent_email}</p>
                </SheetHeader>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: "Confirmed", value: selected.confirmed ?? 0 },
                    { label: "Pending", value: selected.pending ?? 0 },
                    { label: "Present", value: selected.present ?? 0 },
                    { label: "Homework", value: (selected.homework || []).length },
                  ].map((k) => (
                    <div key={k.label} className="rounded-2xl border bg-card p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k.label}</div>
                      <div className="mt-0.5 text-2xl font-bold">{k.value}</div>
                    </div>
                  ))}
                </div>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Classes</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(selected.classes || []).map((c) => (
                      <span key={c} className="rounded-full border bg-background px-2.5 py-0.5 text-xs font-medium">{c}</span>
                    ))}
                    {!(selected.classes || []).length && <p className="text-sm text-muted-foreground">No classes linked.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Attendance</h3>
                  <div className="mb-2 flex gap-3 text-xs text-muted-foreground">
                    <span>Present {selected.present ?? 0}</span>
                    <span>Absent {selected.absent ?? 0}</span>
                    <span>Late {selected.late ?? 0}</span>
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {(selected.attendance || []).slice(0, 12).map((a) => (
                      <div key={String(a.id)} className="flex justify-between gap-2 rounded-lg border bg-background px-2 py-1.5 text-xs">
                        <span>{a.date ? new Date(String(a.date)).toLocaleDateString() : "—"}</span>
                        <span className="font-medium capitalize">{String(a.status)}</span>
                      </div>
                    ))}
                    {!(selected.attendance || []).length && <p className="text-sm text-muted-foreground">No attendance records.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Tutor notes</h3>
                  <div className="space-y-1.5">
                    {(selected.progress || []).map((p) => (
                      <div key={String(p.id)} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div className="font-medium">{String(p.title)}</div>
                        {p.summary ? <p className="text-xs text-muted-foreground">{String(p.summary)}</p> : null}
                      </div>
                    ))}
                    {(selected.notes || [])
                      .filter((n) => !(selected.progress || []).some((p) => p.summary === n))
                      .map((n, i) => (
                        <div key={`n-${i}`} className="rounded-lg border bg-background px-2.5 py-2 text-sm text-muted-foreground">
                          {n}
                        </div>
                      ))}
                    {!(selected.progress || []).length && !(selected.notes || []).length && (
                      <p className="text-sm text-muted-foreground">No notes yet.</p>
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Homework submitted</h3>
                  <div className="space-y-1.5">
                    {(selected.homework || []).map((h) => (
                      <div key={String(h.id)} className="flex items-start justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div className="min-w-0">
                          <div className="font-medium">{String(h.title)}</div>
                          <div className="text-xs text-muted-foreground">
                            {h.submitted_at ? new Date(String(h.submitted_at)).toLocaleString() : "—"} · {String(h.status)}
                            {h.file_name ? ` · ${String(h.file_name)}` : ""}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="shrink-0 text-destructive"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "homework",
                              id: Number(h.id),
                              label: String(h.title || "this homework"),
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                    {!(selected.homework || []).length && <p className="text-sm text-muted-foreground">No homework submitted.</p>}
                  </div>
                </section>

                <section className="rounded-2xl border bg-card p-3">
                  <h3 className="mb-2 text-sm font-semibold">Bookings</h3>
                  <div className="space-y-1.5">
                    {(selected.bookings || []).map((b) => (
                      <div key={String(b.id)} className="flex items-start justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm">
                        <div>
                          <div className="font-medium">{String(b.offering)}</div>
                          <div className="text-xs text-muted-foreground">
                            {String(b.status)} · {String(b.requested_slot || "No slot")}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="shrink-0 text-destructive"
                          onClick={() =>
                            setDeleteTarget({
                              kind: "booking",
                              id: Number(b.id),
                              label: `${String(b.offering)} booking`,
                            })
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>

                {(selected.meetings || []).length > 0 && (
                  <section className="rounded-2xl border bg-card p-3">
                    <h3 className="mb-2 text-sm font-semibold">Meetings</h3>
                    <div className="space-y-1.5">
                      {(selected.meetings || []).map((m) => (
                        <div key={String(m.id)} className="rounded-lg border bg-background px-2.5 py-2 text-sm">
                          <div className="font-medium">{m.starts_at ? new Date(String(m.starts_at)).toLocaleString() : "—"}</div>
                          <div className="text-xs text-muted-foreground">
                            {String(m.format || "")} · {String(m.status || "")}
                            {m.note ? ` · ${String(m.note)}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </SheetContent>
        </Sheet>

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {deleteTarget?.kind === "homework" ? "homework" : "booking"}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently remove {deleteTarget?.label}. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => void confirmDelete()}>Delete</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{page === "classes" ? "My classes" : "Bookings"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Saved to your tutor account.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {page === "classes" && (
        <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-3">
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Class title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Level" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Days (Mon,Wed,Fri)" value={form.days_of_week} onChange={(e) => setForm({ ...form, days_of_week: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" type="time" placeholder="Start" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" type="time" placeholder="End" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Price £" value={form.price_gbp} onChange={(e) => setForm({ ...form, price_gbp: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Capacity" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm md:col-span-2" placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <Button disabled={!form.title.trim()} onClick={() => void createOffering()}><Plus className="h-4 w-4" /> Create class</Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            {page === "classes" && (
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Schedule</th>
                <th className="px-3 py-2">Students</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            )}
            {page === "bookings" && (
              <tr>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">Slot</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={String(r.id ?? i)} className="border-b last:border-0">
                {page === "classes" && (
                  <>
                    <td className="px-3 py-2 font-medium">{String(r.title)}{r.level ? ` · ${r.level}` : ""}</td>
                    <td className="px-3 py-2">
                      <div>{String(r.schedule || "—")}</div>
                      {(r.start_time || r.end_time) && (
                        <div className="text-xs text-muted-foreground">
                          {String(r.start_time || "—")} – {String(r.end_time || "—")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{String(r.students ?? 0)}</td>
                    <td className="px-3 py-2">{String(r.status)}</td>
                    <td className="px-3 py-2 space-x-1 text-end">
                      <Button size="sm" variant="outline" onClick={() => void openClass(Number(r.id))}>
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void removeOffering(Number(r.id)).catch((e) => toast.error(String(e)))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </>
                )}
                {page === "bookings" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="font-medium">{String(r.student_name)}</div>
                      <div className="text-xs text-muted-foreground">{String(r.parent_email)}</div>
                    </td>
                    <td className="px-3 py-2">{String(r.offering)}</td>
                    <td className="px-3 py-2">{String(r.requested_slot || "—")}</td>
                    <td className="px-3 py-2">{String(r.status)}</td>
                    <td className="px-3 py-2 space-x-1">
                      {r.status === "Pending" && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => void setBookingStatus(Number(r.id), "Confirmed").catch((e) => toast.error(String(e)))}>Confirm</Button>
                          <Button size="sm" variant="ghost" onClick={() => void setBookingStatus(Number(r.id), "Cancelled").catch((e) => toast.error(String(e)))}>Cancel</Button>
                        </>
                      )}
                    </td>
                  </>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={5}>Nothing here yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={!!classOpen} onOpenChange={(open) => !open && setClassOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-xl">
          {classOpen && (
            <>
              <SheetHeader className="space-y-1 text-start">
                <SheetTitle className="text-xl">{classOpen.title}</SheetTitle>
                <p className="text-sm text-muted-foreground">
                  {classOpen.level || "—"} · {classOpen.mode || "online"} · {classOpen.status}
                </p>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Students", value: classOpen.students ?? 0, icon: Users, tone: "bg-sky-50 text-sky-700" },
                  { label: "Confirmed", value: classOpen.confirmed ?? 0, icon: Users, tone: "bg-emerald-50 text-emerald-700" },
                  { label: "Start", value: classOpen.start_time || "—", icon: Clock, tone: "bg-amber-50 text-amber-800" },
                  { label: "End", value: classOpen.end_time || "—", icon: Clock, tone: "bg-violet-50 text-violet-700" },
                ].map((k) => (
                  <div key={k.label} className={`rounded-2xl border p-3 ${k.tone}`}>
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-80">
                      <k.icon className="h-3.5 w-3.5" /> {k.label}
                    </div>
                    <div className="mt-1 text-xl font-bold">{k.value}</div>
                  </div>
                ))}
              </div>

              <section className="rounded-2xl border bg-card p-3 space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Calendar className="h-4 w-4 text-primary" /> Calendar & schedule
                </h3>
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">Days</div>
                    <div className="font-medium">{classOpen.days_of_week || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">Time</div>
                    <div className="font-medium">
                      {classOpen.start_time || "—"} – {classOpen.end_time || "—"}
                    </div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                    <div className="text-xs text-muted-foreground">Schedule</div>
                    <div className="font-medium">{classOpen.schedule || "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">Price</div>
                    <div className="font-medium">{classOpen.price_gbp != null ? `£${classOpen.price_gbp}` : "—"}</div>
                  </div>
                  <div className="rounded-xl border bg-background px-3 py-2">
                    <div className="text-xs text-muted-foreground">Capacity</div>
                    <div className="font-medium">{classOpen.capacity ?? "—"}</div>
                  </div>
                  {classOpen.notes ? (
                    <div className="rounded-xl border bg-background px-3 py-2 sm:col-span-2">
                      <div className="text-xs text-muted-foreground">Notes</div>
                      <div className="font-medium whitespace-pre-wrap">{classOpen.notes}</div>
                    </div>
                  ) : null}
                </div>
              </section>

              <section className="rounded-2xl border bg-card p-3">
                <h3 className="mb-2 text-sm font-semibold">Students in this class</h3>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {(classOpen.students_list || []).map((s) => (
                    <div key={String(s.id)} className="flex justify-between gap-2 rounded-lg border bg-background px-2.5 py-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{String(s.student_name)}</div>
                        <div className="text-xs text-muted-foreground truncate">{String(s.parent_email)}</div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold">{String(s.status)}</span>
                    </div>
                  ))}
                  {!(classOpen.students_list || []).length && (
                    <p className="text-sm text-muted-foreground">No students booked yet.</p>
                  )}
                </div>
              </section>

              <section className="rounded-2xl border bg-card p-3 space-y-3">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" /> Notify all students
                </h3>
                <p className="text-xs text-muted-foreground">
                  Send email + in-app + push to every parent on this class (pending & confirmed).
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "cancelled", label: "Class cancelled" },
                    { id: "emergency", label: "Emergency" },
                    { id: "general", label: "General update" },
                  ].map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => setNotify((n) => ({ ...n, kind: k.id }))}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        notify.kind === k.id ? "border-primary bg-primary text-primary-foreground" : "bg-background"
                      }`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                <input
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  placeholder="Notification title"
                  value={notify.title}
                  onChange={(e) => setNotify((n) => ({ ...n, title: e.target.value }))}
                />
                <textarea
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  rows={3}
                  placeholder="Message to all parents…"
                  value={notify.message}
                  onChange={(e) => setNotify((n) => ({ ...n, message: e.target.value }))}
                />
                <Button disabled={notifyBusy} onClick={() => void sendClassNotify()}>
                  <Send className="h-4 w-4" /> {notifyBusy ? "Sending…" : "Send to all"}
                </Button>
              </section>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
