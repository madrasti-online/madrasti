import { useEffect, useState } from "react";
import { BadgeCheck, Copy, Download, Eye, EyeOff, Pencil, Plus, RefreshCw, Star, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { AdminSchoolEditor } from "@/components/dash/AdminSchoolEditor";
import { AdminTutorDrawer } from "@/components/dash/AdminTutorDrawer";
import { AdminUsers } from "@/components/dash/AdminUsers";
import { AdminOrders } from "@/components/dash/AdminOrders";
import { adminApi, downloadCsv, qs } from "@/lib/admin-api";

type Page = "schools" | "tutors" | "users" | "orders";

type SchoolRow = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  address?: string | null;
  description?: string | null;
  country_code?: string | null;
  logo_url?: string | null;
  students: number;
  is_listed: boolean;
  is_verified: boolean;
  is_featured: boolean;
  is_claimed: boolean;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const emptySchoolForm = {
  name: "",
  name_ar: "",
  city: "",
  address: "",
  country_code: "GB",
  description: "",
  is_listed: true,
  is_verified: false,
  is_featured: false,
};

export function AdminOps({ page }: { page: Page }) {
  if (page === "users") return <AdminUsers />;
  if (page === "orders") return <AdminOrders />;
  return <AdminOpsList key={page} page={page} />;
}

function AdminOpsList({ page }: { page: Page }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [suspended, setSuspended] = useState<Record<number, string>>({});
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [tutorId, setTutorId] = useState<number | null>(null);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptySchoolForm);

  const load = async () => {
    const path =
      page === "schools"
        ? `/modules/ops/admin/schools?q=${encodeURIComponent(q)}`
        : page === "tutors"
          ? `/modules/ops/admin/tutors?q=${encodeURIComponent(q)}`
          : page === "users"
            ? `/modules/ops/admin/users?q=${encodeURIComponent(q)}`
            : `/modules/ops/admin/orders`;
    const res = await fetch(`${API_BASE}${path}`, { headers: headers() });
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    setRows((await res.json()) as Record<string, unknown>[]);
    if (page === "schools") {
      const list = await adminApi<{ organisation_id: number; reason: string }[]>("/admin/schools/suspended").catch(() => []);
      setSuspended(Object.fromEntries(list.map((s) => [s.organisation_id, s.reason])));
    }
  };

  useEffect(() => {
    setEditingId(null);
    setTutorId(null);
    setTutorOpen(false);
    setCreating(false);
    setForm(emptySchoolForm);
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [page]);

  const patchSchool = async (id: number, body: Record<string, unknown>, okMsg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Update failed (${res.status})`);
      toast.success(okMsg);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const createSchool = async () => {
    if (!form.name.trim()) {
      toast.error("Name required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          ...form,
          name_ar: form.name_ar || null,
          city: form.city || null,
          address: form.address || null,
          description: form.description || null,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Create failed (${res.status})`);
      toast.success("School created");
      setCreating(false);
      setForm(emptySchoolForm);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const duplicateSchool = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/schools/${id}/duplicate`, {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Duplicate failed (${res.status})`);
      const data = await res.json();
      toast.success(`Duplicated as ${data.name} (hidden until you list it)`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const toggleUser = async (id: number, is_active: boolean) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/users/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ is_active }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || `Update failed (${res.status})`);
      toast.success(is_active ? "Activated" : "Deactivated");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const title =
    page === "schools" ? "Schools" : page === "tutors" ? "Tutors" : page === "users" ? "Users" : "Orders";

  if (page === "schools" && editingId != null) {
    return (
      <AdminSchoolEditor
        schoolId={editingId}
        onBack={() => {
          setEditingId(null);
          void load().catch((e) => toast.error(String(e)));
        }}
        onChanged={() => void load().catch(() => undefined)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {page === "schools"
              ? "Open a school for the full profile page. Green badge = verified; dim badge = not verified."
              : page === "tutors"
                ? "Private vs school-connected tutors. Open a tutor for photo, certificates, verify, block & enable."
                : "Live platform data."}
          </p>
        </div>
        <div className="flex gap-2">
          {page !== "orders" && (
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="Search…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void load().catch((err) => toast.error(String(err)))}
            />
          )}
          {page === "schools" && (
            <Button
              onClick={() => {
                setEditingId(null);
                setCreating(true);
                setForm(emptySchoolForm);
              }}
            >
              <Plus className="h-4 w-4" /> Add school
            </Button>
          )}
          {page === "schools" && (
            <Button
              variant="outline"
              onClick={() =>
                void downloadCsv(`/admin/schools/export.csv${qs({ q })}`, "madrasti-schools.csv").catch((e) =>
                  toast.error(e instanceof Error ? e.message : "Export failed"),
                )
              }
            >
              <Download className="h-4 w-4" /> Export CSV
            </Button>
          )}
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      {page === "schools" && creating && (
        <div className="grid gap-2 rounded-2xl border bg-card p-4 md:grid-cols-2">
          <div className="md:col-span-2 text-sm font-semibold">New school</div>
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Arabic name" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Country (GB)" value={form.country_code} onChange={(e) => setForm({ ...form, country_code: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm md:col-span-2" placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <textarea className="rounded-md border px-3 py-2 text-sm md:col-span-2" rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>Listed (public)</span>
            <Switch checked={form.is_listed} onCheckedChange={(v) => setForm({ ...form, is_listed: v })} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>Featured</span>
            <Switch checked={form.is_featured} onCheckedChange={(v) => setForm({ ...form, is_featured: v })} />
          </label>
          <div className="md:col-span-2 flex gap-2">
            <Button disabled={busy} onClick={() => void createSchool()}>
              Create
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setCreating(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[840px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            {page === "schools" && (
              <tr>
                <th className="px-3 py-2">School</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Students</th>
                <th className="px-3 py-2">Flags</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            )}
            {page === "tutors" && (
              <tr>
                <th className="px-3 py-2">Tutor</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Subjects</th>
                <th className="px-3 py-2">City</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            )}
            {page === "users" && (
              <tr>
                <th className="px-3 py-2">User</th>
                <th className="px-3 py-2">Role</th>
                <th className="px-3 py-2">Joined</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            )}
            {page === "orders" && (
              <tr>
                <th className="px-3 py-2">Order</th>
                <th className="px-3 py-2">Buyer</th>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Total</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id ?? `${r.email}-${r.display_name}`)} className="border-b last:border-0 align-top">
                {page === "schools" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <BadgeCheck
                          className={`h-5 w-5 shrink-0 ${r.is_verified ? "text-emerald-500" : "text-muted-foreground/30"}`}
                          aria-label={r.is_verified ? "Verified" : "Not verified"}
                        />
                        <div>
                          <div className="flex items-center gap-2 font-medium">
                            {String(r.name)}
                            {suspended[Number(r.id)] != null && (
                              <span
                                className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-red-700"
                                title={suspended[Number(r.id)]}
                              >
                                Suspended
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground">{String(r.slug)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">{String(r.city || "—")}</td>
                    <td className="px-3 py-2">{String(r.students)}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.is_featured ? "Featured · " : ""}
                      {r.is_claimed ? "Claimed · " : "Unclaimed · "}
                      {r.is_listed ? "Listed" : "Blocked/Hidden"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditingId(Number(r.id))}>
                          <Pencil className="h-3.5 w-3.5" /> Open
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void patchSchool(Number(r.id), { is_featured: !r.is_featured }, r.is_featured ? "Unfeatured" : "Featured")}
                        >
                          <Star className="h-3.5 w-3.5" /> {r.is_featured ? "Unfeature" : "Feature"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void patchSchool(
                              Number(r.id),
                              { is_listed: !r.is_listed },
                              r.is_listed ? "Blocked (hidden from directory)" : "Unblocked (listed)",
                            )
                          }
                        >
                          {r.is_listed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {r.is_listed ? "Block" : "Unblock"}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void duplicateSchool(Number(r.id))}>
                          <Copy className="h-3.5 w-3.5" /> Duplicate
                        </Button>
                      </div>
                    </td>
                  </>
                )}
                {page === "tutors" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {r.photo_url ? (
                          <img src={String(r.photo_url)} alt="" className="h-9 w-9 rounded-full object-cover" />
                        ) : (
                          <div className="grid h-9 w-9 place-items-center rounded-full bg-muted text-xs font-bold">
                            {String(r.display_name || "?").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5 font-medium">
                            <BadgeCheck className={`h-4 w-4 ${r.is_verified ? "text-emerald-500" : "text-muted-foreground/30"}`} />
                            {String(r.display_name)}
                          </div>
                          <div className="text-xs text-muted-foreground">{String(r.email || r.slug)}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-sm font-medium">{r.connection === "school" ? "School" : "Private"}</div>
                      {Array.isArray(r.schools) && (r.schools as { school_name: string }[]).length > 0 && (
                        <div className="text-xs text-muted-foreground">
                          {(r.schools as { school_name: string }[]).map((s) => s.school_name).join(", ")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">{String(r.subjects || "—")}</td>
                    <td className="px-3 py-2">{String(r.city || "—")}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.is_verified ? "Verified · " : "Unverified · "}
                      {r.is_listed ? "Listed" : "Blocked"}
                      {r.is_active === false ? " · Disabled" : ""}
                      {Number(r.cert_count || 0) > 0 ? ` · ${r.cert_count} docs` : ""}
                    </td>
                    <td className="px-3 py-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTutorId(Number(r.id));
                          setTutorOpen(true);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Open
                      </Button>
                    </td>
                  </>
                )}
                {page === "users" && (
                  <>
                    <td className="px-3 py-2">
                      <div className="font-medium">{String(r.full_name)}</div>
                      <div className="text-xs text-muted-foreground">{String(r.email)}</div>
                    </td>
                    <td className="px-3 py-2">{String(r.global_role)}{r.is_tutor ? " · tutor" : ""}</td>
                    <td className="px-3 py-2 text-xs">{String(r.created_at || "—").slice(0, 10)}</td>
                    <td className="px-3 py-2">{r.is_active ? "Active" : "Disabled"}</td>
                    <td className="px-3 py-2">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void toggleUser(Number(r.id), !r.is_active)}>
                        {r.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                        {r.is_active ? "Disable" : "Enable"}
                      </Button>
                    </td>
                  </>
                )}
                {page === "orders" && (
                  <>
                    <td className="px-3 py-2 font-medium">#{String(r.id)}</td>
                    <td className="px-3 py-2">
                      <div>{String(r.buyer_name)}</div>
                      <div className="text-xs text-muted-foreground">{String(r.buyer_email)}</div>
                    </td>
                    <td className="px-3 py-2">{String(r.product)} × {String(r.quantity)}</td>
                    <td className="px-3 py-2">£{Number(r.total_gbp).toFixed(2)}</td>
                    <td className="px-3 py-2">{String(r.status)}{r.payment_provider ? ` · ${r.payment_provider}` : ""}</td>
                  </>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="px-3 py-8 text-center text-muted-foreground" colSpan={6}>
                  No rows yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <AdminTutorDrawer
        tutorId={tutorId}
        open={tutorOpen}
        onOpenChange={(open) => {
          setTutorOpen(open);
          if (!open) setTutorId(null);
        }}
        onChanged={() => void load().catch(() => undefined)}
      />
    </div>
  );
}
