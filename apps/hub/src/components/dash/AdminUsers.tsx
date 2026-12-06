import { useCallback, useEffect, useState } from "react";
import { Copy, Download, KeyRound, Link2, Plus, RefreshCw, Save, Search, ShieldCheck, Trash2, UserCheck, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AdminPager } from "@/components/dash/AdminPager";
import { adminApi, downloadCsv, fmtDate, qs, type Paged } from "@/lib/admin-api";

type Membership = { id: number; organisation_id: number; organisation_name: string; role: string; created_at: string | null };
type UserRow = {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  global_role: "platform_admin" | "user";
  is_active: boolean;
  is_tutor: boolean;
  memberships: Membership[];
  created_at: string | null;
};
type AuditRow = { id: number; at: string | null; actor_email: string | null; summary: string };
type UserDetail = UserRow & {
  tutor: { id: number; display_name: string; is_listed: boolean; is_verified: boolean } | null;
  children: { id: number; name: string; organisation_id: number }[];
  student_profile: { id: number; name: string; organisation_id: number } | null;
  activity: AuditRow[];
};
type SchoolOption = { id: number; name: string; city?: string | null };

const ROLE_FILTERS: { id: string; label: string }[] = [
  { id: "", label: "All roles" },
  { id: "admin", label: "Madrasti admins" },
  { id: "school_admin", label: "School admins" },
  { id: "school_manager", label: "School managers" },
  { id: "teacher", label: "Teachers" },
  { id: "assistant", label: "Assistants" },
  { id: "accountant", label: "Accountants" },
  { id: "parent", label: "Parents" },
  { id: "student", label: "Students" },
  { id: "tutor", label: "Private tutors" },
];
const MEMBERSHIP_ROLES = ["school_admin", "school_manager", "teacher", "assistant", "accountant", "parent", "student"];
const roleLabel = (r: string) => r.replace(/_/g, " ");

function rolesSummary(u: UserRow): string {
  const parts: string[] = [];
  if (u.global_role === "platform_admin") parts.push("Madrasti admin");
  if (u.is_tutor) parts.push("tutor");
  for (const m of u.memberships) parts.push(`${roleLabel(m.role)} · ${m.organisation_name}`);
  return parts.join(", ") || "—";
}

export function AdminUsers() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<UserRow> | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const pageSize = 25;

  const load = useCallback(async () => {
    try {
      setData(await adminApi<Paged<UserRow>>(`/admin/users${qs({ q, role, status, page, page_size: pageSize })}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load users");
    }
  }, [q, role, status, page]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const exportCsv = () =>
    void downloadCsv(`/admin/users/export.csv${qs({ q, role, status })}`, "madrasti-users.csv").catch((e) =>
      toast.error(e instanceof Error ? e.message : "Export failed"),
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every account on Madrasti. Open a user to edit details, change roles, reset the password or delete the account.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-xl border bg-card px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Search name, email or phone"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="rounded-xl border bg-card px-3 py-2 text-sm"
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
        >
          {ROLE_FILTERS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
        <select
          className="rounded-xl border bg-card px-3 py-2 text-sm"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Active and disabled</option>
          <option value="active">Active only</option>
          <option value="disabled">Disabled only</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Roles</th>
              <th className="px-3 py-2">Joined</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((u) => (
              <tr key={u.id} className="cursor-pointer border-b last:border-0 hover:bg-muted/40" onClick={() => setOpenId(u.id)}>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5 font-medium">
                    {u.global_role === "platform_admin" ? <ShieldCheck className="h-4 w-4 text-primary" /> : null}
                    {u.full_name}
                  </div>
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                </td>
                <td className="max-w-[360px] px-3 py-2 text-xs capitalize">{rolesSummary(u)}</td>
                <td className="px-3 py-2 text-xs">{fmtDate(u.created_at)}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      u.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                    }`}
                  >
                    {u.is_active ? "Active" : "Disabled"}
                  </span>
                </td>
              </tr>
            ))}
            {data && !data.items.length ? (
              <tr>
                <td colSpan={4} className="px-3 py-10 text-center text-muted-foreground">
                  No users match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data ? <AdminPager page={page} pageSize={pageSize} total={data.total} onPage={setPage} /> : null}

      <UserSheet
        userId={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => void load()}
      />
    </div>
  );
}

function UserSheet({ userId, onClose, onChanged }: { userId: number | null; onClose: () => void; onChanged: () => void }) {
  const [u, setU] = useState<UserDetail | null>(null);
  const [form, setForm] = useState({ full_name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [resetUrl, setResetUrl] = useState("");
  const [newPw, setNewPw] = useState("");
  const [schoolQ, setSchoolQ] = useState("");
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [addOrg, setAddOrg] = useState<number | null>(null);
  const [addRole, setAddRole] = useState("teacher");
  const [confirmEmail, setConfirmEmail] = useState("");

  const apply = (d: UserDetail) => {
    setU(d);
    setForm({ full_name: d.full_name, email: d.email, phone: d.phone || "" });
  };

  useEffect(() => {
    setU(null);
    setResetUrl("");
    setNewPw("");
    setConfirmEmail("");
    setSchoolQ("");
    setSchools([]);
    setAddOrg(null);
    if (userId == null) return;
    void adminApi<UserDetail>(`/admin/users/${userId}`)
      .then(apply)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load user"));
  }, [userId]);

  useEffect(() => {
    if (schoolQ.trim().length < 2) {
      setSchools([]);
      return;
    }
    const t = window.setTimeout(() => {
      void adminApi<SchoolOption[]>(`/modules/ops/admin/schools${qs({ q: schoolQ.trim(), limit: 10 })}`)
        .then(setSchools)
        .catch(() => setSchools([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [schoolQ]);

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const patch = (body: Record<string, unknown>, ok: string) =>
    run(async () => apply(await adminApi<UserDetail>(`/admin/users/${u!.id}`, { method: "PATCH", body })), ok);

  if (userId == null) return null;

  return (
    <Sheet open={userId != null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
        <SheetHeader className="pb-4 text-start">
          <SheetTitle>{u?.full_name || "User"}</SheetTitle>
          <SheetDescription>{u ? `${u.email} · joined ${fmtDate(u.created_at)}` : "Loading…"}</SheetDescription>
        </SheetHeader>
        {u ? (
          <div className="space-y-6 pb-10">
            <section className="space-y-2 rounded-2xl border p-4">
              <h3 className="font-semibold">Details</h3>
              {(["full_name", "email", "phone"] as const).map((k) => (
                <label key={k} className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    {k === "full_name" ? "Full name" : k === "email" ? "Email (used to sign in)" : "Phone"}
                  </span>
                  <input
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    value={form[k]}
                    onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                  />
                </label>
              ))}
              <p className="text-[11px] text-muted-foreground">
                Changing a parent's email also moves their children's links to the new email.
              </p>
              <Button
                disabled={busy || (form.full_name === u.full_name && form.email === u.email && form.phone === (u.phone || ""))}
                onClick={() =>
                  void patch(
                    {
                      ...(form.full_name !== u.full_name ? { full_name: form.full_name } : {}),
                      ...(form.email !== u.email ? { email: form.email } : {}),
                      ...(form.phone !== (u.phone || "") ? { phone: form.phone } : {}),
                    },
                    "User saved",
                  )
                }
              >
                <Save className="h-4 w-4" /> Save details
              </Button>
            </section>

            <section className="space-y-3 rounded-2xl border p-4">
              <h3 className="font-semibold">Access</h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={u.is_active ? "outline" : "default"}
                  disabled={busy}
                  onClick={() => void patch({ is_active: !u.is_active }, u.is_active ? "Account disabled" : "Account enabled")}
                >
                  {u.is_active ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                  {u.is_active ? "Disable sign-in" : "Enable sign-in"}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    window.confirm(
                      u.global_role === "platform_admin"
                        ? `Remove Madrasti admin rights from ${u.email}?`
                        : `Make ${u.email} a Madrasti admin? They will be able to change everything.`,
                    ) && void patch({ global_role: u.global_role === "platform_admin" ? "user" : "platform_admin" }, "Role changed")
                  }
                >
                  <ShieldCheck className="h-4 w-4" />
                  {u.global_role === "platform_admin" ? "Remove admin rights" : "Make Madrasti admin"}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Disabling signs the user out everywhere straight away.</p>
            </section>

            <section className="space-y-3 rounded-2xl border p-4">
              <h3 className="font-semibold">Password</h3>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy || !u.is_active}
                  onClick={() =>
                    void run(async () => {
                      const r = await adminApi<{ url: string; channel: string }>(`/admin/users/${u.id}/reset-link`, { method: "POST" });
                      setResetUrl(r.url);
                    }, "Reset link sent to the user's email")
                  }
                >
                  <Link2 className="h-4 w-4" /> Send reset link
                </Button>
              </div>
              {resetUrl ? (
                <div className="flex items-center gap-2 rounded-xl bg-muted/50 p-2 text-xs">
                  <span className="min-w-0 flex-1 truncate font-mono">{resetUrl}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void navigator.clipboard.writeText(resetUrl).then(() => toast.success("Link copied (valid 60 minutes)"))}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : null}
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-[200px] flex-1 space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Or set a new password now (min. 8 characters)</span>
                  <input
                    type="text"
                    autoComplete="off"
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={busy || newPw.length < 8}
                  onClick={() =>
                    void run(async () => {
                      await adminApi(`/admin/users/${u.id}/set-password`, { method: "POST", body: { password: newPw } });
                      setNewPw("");
                    }, "Password changed — the user was told by email")
                  }
                >
                  <KeyRound className="h-4 w-4" /> Set password
                </Button>
              </div>
            </section>

            <section className="space-y-3 rounded-2xl border p-4">
              <h3 className="font-semibold">School roles</h3>
              {u.memberships.length ? (
                <ul className="space-y-2">
                  {u.memberships.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate font-medium">{m.organisation_name}</span>
                      <select
                        className="rounded-lg border bg-background px-2 py-1 text-xs capitalize"
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void run(
                            async () =>
                              apply(
                                await adminApi<UserDetail>(`/admin/users/${u.id}/memberships/${m.id}`, {
                                  method: "PATCH",
                                  body: { role: e.target.value },
                                }),
                              ),
                            "Role changed",
                          )
                        }
                      >
                        {MEMBERSHIP_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label="Remove from school"
                        onClick={() =>
                          window.confirm(`Remove ${u.email} from ${m.organisation_name}?`) &&
                          void run(
                            async () =>
                              apply(await adminApi<UserDetail>(`/admin/users/${u.id}/memberships/${m.id}`, { method: "DELETE" })),
                            "Removed from school",
                          )
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not linked to any school.</p>
              )}
              <div className="space-y-2 rounded-xl border border-dashed p-3">
                <p className="text-xs font-medium text-muted-foreground">Add to a school</p>
                <input
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  placeholder="Type a school name"
                  value={schoolQ}
                  onChange={(e) => {
                    setSchoolQ(e.target.value);
                    setAddOrg(null);
                  }}
                />
                {schools.length && addOrg == null ? (
                  <ul className="max-h-40 overflow-y-auto rounded-xl border">
                    {schools.map((s) => (
                      <li key={s.id}>
                        <button
                          type="button"
                          className="w-full px-3 py-1.5 text-start text-sm hover:bg-muted"
                          onClick={() => {
                            setAddOrg(s.id);
                            setSchoolQ(s.name);
                          }}
                        >
                          {s.name}
                          {s.city ? <span className="text-xs text-muted-foreground"> · {s.city}</span> : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="flex gap-2">
                  <select
                    className="flex-1 rounded-xl border bg-background px-3 py-2 text-sm capitalize"
                    value={addRole}
                    onChange={(e) => setAddRole(e.target.value)}
                  >
                    {MEMBERSHIP_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
                  </select>
                  <Button
                    disabled={busy || addOrg == null}
                    onClick={() =>
                      void run(async () => {
                        apply(
                          await adminApi<UserDetail>(`/admin/users/${u.id}/memberships`, {
                            method: "POST",
                            body: { organisation_id: addOrg, role: addRole },
                          }),
                        );
                        setSchoolQ("");
                        setAddOrg(null);
                      }, "Added to school")
                    }
                  >
                    <Plus className="h-4 w-4" /> Add
                  </Button>
                </div>
              </div>
            </section>

            {u.tutor || u.children.length || u.student_profile ? (
              <section className="space-y-1 rounded-2xl border p-4 text-sm">
                <h3 className="mb-1 font-semibold">Linked profiles</h3>
                {u.tutor ? (
                  <p>
                    Private tutor “{u.tutor.display_name}” · {u.tutor.is_verified ? "verified" : "not verified"} ·{" "}
                    {u.tutor.is_listed ? "listed" : "hidden"}
                  </p>
                ) : null}
                {u.student_profile ? <p>Student profile: {u.student_profile.name}</p> : null}
                {u.children.length ? <p>Parent of: {u.children.map((c) => c.name).join(", ")}</p> : null}
              </section>
            ) : null}

            <section className="space-y-2 rounded-2xl border p-4">
              <h3 className="font-semibold">Admin activity on this account</h3>
              {u.activity.length ? (
                <ul className="space-y-1.5 text-xs">
                  {u.activity.map((a) => (
                    <li key={a.id} className="rounded-lg bg-muted/40 px-2 py-1.5">
                      <span className="text-muted-foreground">{fmtDate(a.at, true)} · {a.actor_email}</span>
                      <br />
                      {a.summary}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No admin changes yet.</p>
              )}
            </section>

            <section className="space-y-2 rounded-2xl border border-red-200 bg-red-50/50 p-4">
              <h3 className="font-semibold text-red-800">Delete account</h3>
              <p className="text-xs text-red-900/80">
                Removes the name, email, phone and photo, removes all school roles and blocks sign-in. Invoices, orders and
                history stay for your records. This cannot be undone.
              </p>
              <input
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                placeholder={`Type ${u.email} to confirm`}
                value={confirmEmail}
                onChange={(e) => setConfirmEmail(e.target.value)}
              />
              <Button
                variant="destructive"
                disabled={busy || confirmEmail.trim().toLowerCase() !== u.email.toLowerCase()}
                onClick={() =>
                  void run(async () => {
                    await adminApi(`/admin/users/${u.id}/anonymise`, { method: "POST", body: { confirm_email: confirmEmail } });
                    onClose();
                  }, "Account deleted")
                }
              >
                <Trash2 className="h-4 w-4" /> Delete account
              </Button>
            </section>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </SheetContent>
    </Sheet>
  );
}
