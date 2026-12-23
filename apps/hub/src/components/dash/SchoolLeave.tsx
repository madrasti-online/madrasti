import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { getDashboardUser } from "@/lib/dashboard-session";
import { tx, useLang } from "@/lib/i18n";

type Staff = { user_id: number; full_name: string; role?: string };
type Leave = {
  id: number;
  user_id: number;
  name: string;
  leave_type: string;
  start_on: string;
  end_on: string;
  days: number;
  reason?: string | null;
  status: string;
};

type Props = {
  /** admin = school leave desk; self = teacher requesting their own leave */
  mode?: "admin" | "self";
};

export function SchoolLeave({ mode = "admin" }: Props) {
  useLang();
  const selfMode = mode === "self";
  const [staff, setStaff] = useState<Staff[]>([]);
  const [rows, setRows] = useState<Leave[]>([]);
  const [meId, setMeId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Leave | null>(null);
  const [form, setForm] = useState({ user_id: "", leave_type: "Annual Leave", start_on: "", end_on: "", days: "1", reason: "" });
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const session = await getDashboardUser();
    const uid = session?.id ? Number(session.id) : null;
    setMeId(uid);
    const leaveRes = await fetch(`${API_BASE}/modules/hr_finance/leave`, { headers: headers() });
    const leaveData = await leaveRes.json();
    if (!leaveRes.ok) throw new Error(leaveData.detail || "Leave failed");
    setRows(leaveData as Leave[]);

    if (!selfMode) {
      const s = await fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, { headers: headers() });
      const staffData = await s.json();
      if (!s.ok) throw new Error(staffData.detail || "Staff failed");
      setStaff(staffData as Staff[]);
    } else if (uid) {
      setForm((prev) => ({ ...prev, user_id: String(uid) }));
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [selfMode]);

  const detailHistory = useMemo(() => {
    if (!detail) return [] as Leave[];
    return rows
      .filter((r) => r.user_id === detail.user_id && r.id !== detail.id)
      .sort((a, b) => b.start_on.localeCompare(a.start_on));
  }, [detail, rows]);

  const daysTaken = useMemo(() => {
    if (!detail) return { approved: 0, pending: 0, rejected: 0, total: 0 };
    const mine = rows.filter((r) => r.user_id === detail.user_id);
    const approved = mine.filter((r) => r.status === "Approved").reduce((sum, r) => sum + Number(r.days || 0), 0);
    const pending = mine.filter((r) => r.status === "Pending").reduce((sum, r) => sum + Number(r.days || 0), 0);
    const rejected = mine.filter((r) => r.status === "Rejected").reduce((sum, r) => sum + Number(r.days || 0), 0);
    return { approved, pending, rejected, total: approved + pending };
  }, [detail, rows]);

  const save = async () => {
    const userId = selfMode ? meId : Number(form.user_id);
    if (!userId || !form.start_on || !form.end_on) {
      toast.error(selfMode ? "Dates are required" : "Staff and dates are required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/leave`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          user_id: userId,
          leave_type: form.leave_type,
          start_on: form.start_on,
          end_on: form.end_on,
          days: form.days,
          reason: form.reason || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      toast.success(selfMode ? "Leave request sent" : "Leave request added");
      setForm({
        user_id: selfMode && meId ? String(meId) : "",
        leave_type: "Annual Leave",
        start_on: "",
        end_on: "",
        days: "1",
        reason: "",
      });
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: number, approve: boolean) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/leave/${id}/decide?approve=${approve}`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Update failed");
      toast.success(approve ? "Approved" : "Rejected");
      await load();
      if (detail?.id === id) {
        setDetail((prev) => (prev ? { ...prev, status: approve ? "Approved" : "Rejected" } : prev));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{selfMode ? tx("My leave", "إجازتي") : tx("Leave", "الإجازات")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {selfMode ? tx("Request time off. Your school admin will approve or reject.", "اطلب إجازة. يوافق مدير المدرسة أو يرفض.") : tx("Staff leave requests and approvals.", "طلبات إجازات الموظفين والموافقات.")}
          </p>
        </div>
        <Button
          onClick={() => {
            setForm({
              user_id: selfMode && meId ? String(meId) : "",
              leave_type: "Annual Leave",
              start_on: "",
              end_on: "",
              days: "1",
              reason: "",
            });
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> {selfMode ? "Request leave" : "Leave request"}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              {!selfMode ? <th className="px-3 py-2">Staff</th> : null}
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2">Dates</th>
              <th className="px-3 py-2">Days</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="cursor-pointer border-b last:border-0 hover:bg-muted/40"
                onClick={() => setDetail(r)}
              >
                {!selfMode ? <td className="px-3 py-2 font-medium">{r.name}</td> : null}
                <td className="px-3 py-2">{r.leave_type}</td>
                <td className="px-3 py-2">{r.start_on} – {r.end_on}</td>
                <td className="px-3 py-2">{r.days}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  {!selfMode && r.status === "Pending" ? (
                    <>
                      <button type="button" className="mr-3 text-primary" onClick={() => void decide(r.id, true)}>
                        Approve
                      </button>
                      <button type="button" className="text-destructive" onClick={() => void decide(r.id, false)}>
                        Reject
                      </button>
                    </>
                  ) : (
                    <button type="button" className="text-primary" onClick={() => setDetail(r)}>
                      Open
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={selfMode ? 5 : 6} className="px-3 py-6 text-center text-muted-foreground">
                  No leave requests
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{selfMode ? "Request leave" : "Leave request"}</SheetTitle>
          </SheetHeader>
          {!selfMode ? (
            <label className="text-sm font-semibold">
              Staff
              <select
                className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
                value={form.user_id}
                onChange={(e) => setForm({ ...form, user_id: e.target.value })}
              >
                <option value="">Select</option>
                {staff.map((s) => (
                  <option key={s.user_id} value={s.user_id}>
                    {s.full_name}
                    {s.role ? ` · ${s.role}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="text-sm font-semibold">
            Type
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              value={form.leave_type}
              onChange={(e) => setForm({ ...form, leave_type: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold">
            Days
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              type="number"
              min="0.5"
              step="0.5"
              value={form.days}
              onChange={(e) => setForm({ ...form, days: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold">
            From
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              type="date"
              value={form.start_on}
              onChange={(e) => setForm({ ...form, start_on: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold">
            To
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              type="date"
              value={form.end_on}
              onChange={(e) => setForm({ ...form, end_on: e.target.value })}
            />
          </label>
          <label className="text-sm font-semibold">
            Reason
            <input
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </label>
          <Button disabled={busy} onClick={() => void save()}>
            {selfMode ? "Send request" : "Save request"}
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{selfMode ? detail?.leave_type : detail?.name}</SheetTitle>
          </SheetHeader>
          {detail ? (
            <>
              <div className="grid gap-2 rounded-xl border p-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Type</span>
                  <span className="font-medium">{detail.leave_type}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Dates</span>
                  <span className="font-medium">
                    {detail.start_on} – {detail.end_on}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Days</span>
                  <span className="font-medium">{detail.days}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Status</span>
                  <span className="font-medium">{detail.status}</span>
                </div>
                <div>
                  <div className="text-muted-foreground">Reason</div>
                  <p className="mt-1 font-medium">{detail.reason?.trim() || "No reason given"}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Approved</div>
                  <div className="mt-1 text-lg font-bold">{daysTaken.approved}</div>
                </div>
                <div className="rounded-xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Pending</div>
                  <div className="mt-1 text-lg font-bold">{daysTaken.pending}</div>
                </div>
                <div className="rounded-xl border p-3">
                  <div className="text-xs uppercase text-muted-foreground">Taken / open</div>
                  <div className="mt-1 text-lg font-bold">{daysTaken.total}</div>
                </div>
              </div>

              {!selfMode && detail.status === "Pending" ? (
                <div className="flex gap-2">
                  <Button disabled={busy} onClick={() => void decide(detail.id, true)}>
                    Approve
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void decide(detail.id, false)}>
                    Reject
                  </Button>
                </div>
              ) : null}

              <div>
                <h3 className="text-sm font-semibold">Older leave</h3>
                <div className="mt-2 space-y-2">
                  {detailHistory.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No earlier leave for this person.</p>
                  ) : (
                    detailHistory.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        className="w-full rounded-xl border px-3 py-2 text-left text-sm hover:bg-muted/40"
                        onClick={() => setDetail(h)}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{h.leave_type}</span>
                          <span>{h.status}</span>
                        </div>
                        <div className="mt-1 text-muted-foreground">
                          {h.start_on} – {h.end_on} · {h.days} day{h.days === 1 ? "" : "s"}
                        </div>
                        {h.reason?.trim() ? <div className="mt-1 line-clamp-2">{h.reason}</div> : null}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
