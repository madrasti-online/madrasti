import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, MessageSquare, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { reportBrandHeaderHtml } from "@/lib/report-brand";

type PayoutRow = {
  request_id: string;
  tutor_id: number;
  tutor_name: string;
  tutor_email: string;
  amount: number;
  currency: string;
  note?: string | null;
  status: string;
  created_at?: string | null;
  paid_at?: string | null;
  rejected_at?: string | null;
  wire_ref?: string | null;
  admin_note?: string | null;
  bank?: {
    account_name?: string | null;
    bank_name?: string | null;
    sort_code?: string | null;
    account_number?: string | null;
    iban?: string | null;
  };
  available_balance?: number;
  net_total?: number;
  paid_out_total?: number;
  estimated_total?: number;
  admin_charge_percent?: number;
  admin_charge_amount?: number;
  confirmed_bookings?: number;
  classes_count?: number;
  live_sessions?: number;
  ended_sessions?: number;
  payout_history_count?: number;
};

type Dossier = {
  tutor: Record<string, unknown>;
  bank: Record<string, unknown>;
  wallet: Record<string, unknown>;
  payouts: Record<string, unknown>[];
  classes: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  sessions: Record<string, unknown>[];
  summary: Record<string, number>;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(currency: string, n: unknown) {
  return `${currency} ${Number(n || 0).toFixed(2)}`;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AdminCashouts() {
  const [items, setItems] = useState<PayoutRow[]>([]);
  const [filter, setFilter] = useState<"Pending" | "Paid" | "Rejected" | "All">("Pending");
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingAmount, setPendingAmount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [wireRef, setWireRef] = useState<Record<string, string>>({});
  const [guideOpen, setGuideOpen] = useState(false);
  const [openRow, setOpenRow] = useState<PayoutRow | null>(null);
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [dossierBusy, setDossierBusy] = useState(false);
  const [msgTitle, setMsgTitle] = useState("Cashout update");
  const [msgBody, setMsgBody] = useState("");
  const [msgBusy, setMsgBusy] = useState(false);

  const load = async () => {
    const q = filter === "All" ? "" : `?status=${encodeURIComponent(filter)}`;
    const res = await fetch(`${API_BASE}/modules/ops/admin/payouts${q}`, { headers: headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
    setItems((data.items || []) as PayoutRow[]);
    setPendingCount(Number(data.pending_count || 0));
    setPendingAmount(Number(data.pending_amount || 0));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [filter]);

  const openDossier = async (row: PayoutRow) => {
    setOpenRow(row);
    setDossier(null);
    setDossierBusy(true);
    setMsgTitle("Cashout update");
    setMsgBody("");
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/payouts/${row.tutor_id}/dossier`, {
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
      setDossier(data as Dossier);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Load failed");
      setOpenRow(null);
    } finally {
      setDossierBusy(false);
    }
  };

  const act = async (row: PayoutRow, action: "mark-paid" | "reject") => {
    const key = `${row.tutor_id}-${row.request_id}`;
    setBusyId(key);
    try {
      const res = await fetch(
        `${API_BASE}/modules/ops/admin/payouts/${row.tutor_id}/${row.request_id}/${action}`,
        {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            wire_ref: wireRef[key]?.trim() || null,
            note: action === "reject" ? "Rejected by admin" : null,
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Action failed");
      if (action === "mark-paid") {
        const after = (data.wallet_after || {}) as Record<string, number>;
        toast.success(
          `Paid — wallet updated. Paid out £${Number(after.paid_out_total ?? data.paid_out_total ?? 0).toFixed(2)} · Available £${Number(after.available_balance ?? data.available_balance ?? 0).toFixed(2)}`,
        );
      } else {
        const after = (data.wallet_after || {}) as Record<string, number>;
        toast.success(
          `Rejected — amount returned. Available £${Number(after.available_balance ?? data.available_balance ?? 0).toFixed(2)}`,
        );
      }
      await load();
      if (openRow?.tutor_id === row.tutor_id) await openDossier(row);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const sendMessage = async () => {
    if (!openRow) return;
    if (!msgTitle.trim() || !msgBody.trim()) {
      toast.error("Title and message required");
      return;
    }
    setMsgBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/payouts/${openRow.tutor_id}/message`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ title: msgTitle.trim(), message: msgBody.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Send failed");
      toast.success(data.emailed ? "Message sent (in-app + email)" : "Message sent (in-app)");
      setMsgBody("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setMsgBusy(false);
    }
  };

  const exportExcel = (scope: "list" | "dossier") => {
    if (scope === "list") {
      const rows = items
        .map((r) => {
          const bank = r.bank || {};
          return `<tr>
            <td>${escapeHtml(r.tutor_name)}</td>
            <td>${escapeHtml(r.tutor_email)}</td>
            <td>${escapeHtml(String(r.request_id))}</td>
            <td>${Number(r.amount).toFixed(2)}</td>
            <td>${escapeHtml(r.currency)}</td>
            <td>${escapeHtml(r.status)}</td>
            <td>${escapeHtml(r.created_at ? new Date(r.created_at).toLocaleString() : "")}</td>
            <td>${escapeHtml(r.paid_at ? new Date(r.paid_at).toLocaleString() : "")}</td>
            <td>${escapeHtml(String(r.wire_ref || ""))}</td>
            <td>${escapeHtml(String(bank.account_name || ""))}</td>
            <td>${escapeHtml(String(bank.sort_code || ""))}</td>
            <td>${escapeHtml(String(bank.account_number || bank.iban || ""))}</td>
            <td>${Number(r.net_total || 0).toFixed(2)}</td>
            <td>${Number(r.available_balance || 0).toFixed(2)}</td>
            <td>${Number(r.paid_out_total || 0).toFixed(2)}</td>
            <td>${Number(r.classes_count || 0)}</td>
            <td>${Number(r.ended_sessions || 0)}</td>
            <td>${Number(r.confirmed_bookings || 0)}</td>
          </tr>`;
        })
        .join("");
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tutor cashouts</title></head><body>
        ${reportBrandHeaderHtml({ title: "Tutor cashouts", subtitle: `${filter} queue` })}
        <p>Exported ${new Date().toLocaleString()}</p>
        <table border="1" cellpadding="4" cellspacing="0">
          <tr>
            <th>Tutor</th><th>Email</th><th>Request</th><th>Amount</th><th>Currency</th><th>Status</th>
            <th>Requested</th><th>Paid at</th><th>Wire ref</th><th>Account name</th><th>Sort code</th><th>Account / IBAN</th>
            <th>Net</th><th>Available</th><th>Paid out</th><th>Classes</th><th>Ended sessions</th><th>Confirmed bookings</th>
          </tr>
          ${rows}
        </table></body></html>`;
      downloadBlob(
        `tutor-cashouts-${filter.toLowerCase()}.xls`,
        `\uFEFF${html}`,
        "application/vnd.ms-excel;charset=utf-8",
      );
      toast.success("Excel exported");
      return;
    }
    if (!dossier || !openRow) return;
    const w = dossier.wallet || {};
    const cur = String(w.currency || openRow.currency || "GBP");
    const payoutRows = (dossier.payouts || [])
      .map(
        (p) => `<tr>
        <td>${escapeHtml(String(p.id || ""))}</td>
        <td>${Number(p.amount || 0).toFixed(2)}</td>
        <td>${escapeHtml(String(p.status || ""))}</td>
        <td>${escapeHtml(p.created_at ? new Date(String(p.created_at)).toLocaleString() : "")}</td>
        <td>${escapeHtml(p.paid_at ? new Date(String(p.paid_at)).toLocaleString() : "")}</td>
        <td>${escapeHtml(String(p.wire_ref || ""))}</td>
      </tr>`,
      )
      .join("");
    const classRows = (dossier.classes || [])
      .map(
        (c) => `<tr>
        <td>#${escapeHtml(String(c.id))}</td>
        <td>${escapeHtml(String(c.title || ""))}</td>
        <td>${escapeHtml(String(c.status || ""))}</td>
        <td>${escapeHtml(String(c.schedule || ""))}</td>
        <td>${c.price_gbp != null ? Number(c.price_gbp).toFixed(2) : ""}</td>
      </tr>`,
      )
      .join("");
    const payRows = (dossier.payments || [])
      .map(
        (p) => `<tr>
        <td>${escapeHtml(String(p.student_name || ""))}</td>
        <td>${escapeHtml(String(p.parent_email || ""))}</td>
        <td>${escapeHtml(String(p.offering || ""))}</td>
        <td>${Number(p.amount || 0).toFixed(2)}</td>
        <td>${escapeHtml(String(p.payment_status || p.status || ""))}</td>
      </tr>`,
      )
      .join("");
    const sessRows = (dossier.sessions || [])
      .map(
        (s) => `<tr>
        <td>#${escapeHtml(String(s.id))}</td>
        <td>${escapeHtml(String(s.title || ""))}</td>
        <td>${escapeHtml(String(s.status || ""))}</td>
        <td>${escapeHtml(s.started_at ? new Date(String(s.started_at)).toLocaleString() : "")}</td>
        <td>${escapeHtml(s.ended_at ? new Date(String(s.ended_at)).toLocaleString() : "")}</td>
      </tr>`,
      )
      .join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cashout dossier</title></head><body>
      ${reportBrandHeaderHtml({ title: openRow.tutor_name, subtitle: "Cashout dossier", leftName: openRow.tutor_name })}
      <p>${escapeHtml(openRow.tutor_email)} · exported ${new Date().toLocaleString()}</p>
      <h3>Wallet</h3>
      <p>Gross ${money(cur, w.estimated_total)} · Admin ${Number(w.admin_charge_percent || 0)}% (${money(cur, w.admin_charge_amount)}) · Net ${money(cur, w.net_total)} · Available ${money(cur, w.available_balance)} · Paid out ${money(cur, w.paid_out_total)}</p>
      <h3>Cashout history</h3>
      <table border="1" cellpadding="4"><tr><th>ID</th><th>Amount</th><th>Status</th><th>Requested</th><th>Paid</th><th>Wire</th></tr>${payoutRows}</table>
      <h3>Classes</h3>
      <table border="1" cellpadding="4"><tr><th>ID</th><th>Title</th><th>Status</th><th>Schedule</th><th>Price</th></tr>${classRows}</table>
      <h3>Student payments</h3>
      <table border="1" cellpadding="4"><tr><th>Student</th><th>Parent</th><th>Class</th><th>Amount</th><th>Payment</th></tr>${payRows}</table>
      <h3>Sessions</h3>
      <table border="1" cellpadding="4"><tr><th>ID</th><th>Title</th><th>Status</th><th>Started</th><th>Ended</th></tr>${sessRows}</table>
    </body></html>`;
    downloadBlob(
      `cashout-dossier-${openRow.tutor_id}.xls`,
      `\uFEFF${html}`,
      "application/vnd.ms-excel;charset=utf-8",
    );
    toast.success("Dossier Excel exported");
  };

  const currency = openRow?.currency || String(dossier?.wallet?.currency || "GBP");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Tutor cashouts</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pending · {pendingCount} · £{pendingAmount.toFixed(2)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => exportExcel("list")}>
            <Download className="h-4 w-4" /> Export Excel
          </Button>
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["Pending", "Paid", "Rejected", "All"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
            {f}
          </Button>
        ))}
        <Button asChild size="sm" variant="ghost">
          <Link to="/dashboard/$page" params={{ page: "bookingPayments" }}>
            Student payments
          </Link>
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Tutor</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Classes / sessions</th>
              <th className="px-3 py-2">Wallet</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => {
              const key = `${r.tutor_id}-${r.request_id}`;
              return (
                <tr key={key} className="border-b align-top last:border-0">
                  <td className="px-3 py-3">
                    <div className="font-medium">{r.tutor_name}</div>
                    <div className="text-xs text-muted-foreground">{r.tutor_email}</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-semibold tabular-nums">
                    {r.currency} {Number(r.amount || 0).toFixed(2)}
                    {r.note ? <div className="text-xs font-normal text-muted-foreground">{r.note}</div> : null}
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">
                    <div>{Number(r.classes_count || 0)} classes</div>
                    <div>
                      {Number(r.live_sessions || 0)} live · {Number(r.ended_sessions || 0)} finished
                    </div>
                    <div>{Number(r.confirmed_bookings || 0)} paid bookings</div>
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">
                    <div>Avail £{Number(r.available_balance || 0).toFixed(2)}</div>
                    <div>Net £{Number(r.net_total || 0).toFixed(2)}</div>
                    <div>Paid out £{Number(r.paid_out_total || 0).toFixed(2)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        r.status === "Pending"
                          ? "bg-amber-50 text-amber-800"
                          : r.status === "Paid"
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {r.status}
                    </span>
                    {r.wire_ref ? <div className="mt-1 text-[11px] text-muted-foreground">Ref · {r.wire_ref}</div> : null}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => void openDossier(r)}>
                        Open
                      </Button>
                      {r.status === "Pending" ? (
                        <Button
                          size="sm"
                          disabled={busyId === key}
                          onClick={() => {
                            if (
                              !window.confirm(
                                `Mark paid and deduct ${r.currency} ${Number(r.amount).toFixed(2)} from wallet?`,
                              )
                            )
                              return;
                            void act(r, "mark-paid");
                          }}
                        >
                          Mark paid
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!items.length && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                  No cashouts in this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Sheet open={!!openRow} onOpenChange={(o) => !o && setOpenRow(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 overflow-y-auto sm:max-w-xl">
          <SheetHeader className="pb-4 text-start">
            <SheetTitle>{openRow?.tutor_name || "Cashout"}</SheetTitle>
            <SheetDescription>
              {openRow?.tutor_email} · request {openRow?.request_id}
            </SheetDescription>
          </SheetHeader>

          {dossierBusy && <p className="text-sm text-muted-foreground">Loading full dossier…</p>}

          {dossier && openRow ? (
            <div className="space-y-5 pb-8">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => exportExcel("dossier")}>
                  <Download className="h-4 w-4" /> Export Excel
                </Button>
                {openRow.status === "Pending" ? (
                  <>
                    <input
                      className="min-w-[10rem] flex-1 rounded-md border px-2 py-1.5 text-sm"
                      placeholder="Wire / transfer ref"
                      value={wireRef[`${openRow.tutor_id}-${openRow.request_id}`] || ""}
                      onChange={(e) =>
                        setWireRef({
                          ...wireRef,
                          [`${openRow.tutor_id}-${openRow.request_id}`]: e.target.value,
                        })
                      }
                    />
                    <Button
                      size="sm"
                      disabled={busyId === `${openRow.tutor_id}-${openRow.request_id}`}
                      onClick={() => {
                        if (
                          !window.confirm(
                            `Mark paid and deduct ${openRow.currency} ${Number(openRow.amount).toFixed(2)}?`,
                          )
                        )
                          return;
                        void act(openRow, "mark-paid");
                      }}
                    >
                      Mark paid
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === `${openRow.tutor_id}-${openRow.request_id}`}
                      onClick={() => {
                        if (!window.confirm("Reject this cashout?")) return;
                        void act(openRow, "reject");
                      }}
                    >
                      Reject
                    </Button>
                  </>
                ) : null}
              </div>

              <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ["Avail", dossier.wallet.available_balance],
                  ["Net", dossier.wallet.net_total],
                  ["Paid out", dossier.wallet.paid_out_total],
                  ["Gross", dossier.wallet.estimated_total],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-xl border bg-card p-3">
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums">{money(currency, val)}</div>
                  </div>
                ))}
              </section>

              <section className="rounded-xl border p-3 text-sm">
                <div className="mb-2 font-semibold">This request</div>
                <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    Amount · <span className="font-semibold text-foreground">{money(currency, openRow.amount)}</span>
                  </div>
                  <div>
                    Status · <span className="font-semibold text-foreground">{openRow.status}</span>
                  </div>
                  <div>Requested · {openRow.created_at ? new Date(openRow.created_at).toLocaleString() : "—"}</div>
                  <div>Paid · {openRow.paid_at ? new Date(openRow.paid_at).toLocaleString() : "—"}</div>
                  <div>Wire · {openRow.wire_ref || "—"}</div>
                  <div>
                    Admin charge · {Number(dossier.wallet.admin_charge_percent || 0)}% (
                    {money(currency, dossier.wallet.admin_charge_amount)})
                  </div>
                </div>
              </section>

              <section className="rounded-xl border p-3 text-sm">
                <div className="mb-2 font-semibold">Bank</div>
                <div className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>Name · {String(dossier.bank.account_name || "—")}</div>
                  <div>Bank · {String(dossier.bank.bank_name || "—")}</div>
                  <div>Sort · {String(dossier.bank.sort_code || "—")}</div>
                  <div>Account · {String(dossier.bank.account_number || dossier.bank.iban || "—")}</div>
                </div>
              </section>

              <section className="rounded-xl border p-3 text-sm">
                <div className="mb-2 font-semibold">
                  Summary · {dossier.summary.classes} classes · {dossier.summary.ended_sessions} finished ·{" "}
                  {dossier.summary.paid_students} paid students
                </div>
                <div className="text-xs text-muted-foreground">
                  Live now {dossier.summary.live_sessions} · unpaid {dossier.summary.unpaid_students} · cashouts paid{" "}
                  {dossier.summary.paid_cashouts} · pending {dossier.summary.pending_cashouts}
                </div>
              </section>

              <section className="rounded-xl border p-3">
                <div className="mb-2 text-sm font-semibold">All cashouts (incl. old paid)</div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {(dossier.payouts || []).map((p) => (
                    <div key={String(p.id)} className="rounded-lg border bg-background px-2.5 py-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold">
                          {money(String(p.currency || currency), p.amount)} · {String(p.status)}
                        </span>
                        <span className="text-muted-foreground">{String(p.id)}</span>
                      </div>
                      <div className="mt-0.5 text-muted-foreground">
                        {p.created_at ? new Date(String(p.created_at)).toLocaleString() : "—"}
                        {p.paid_at ? ` · paid ${new Date(String(p.paid_at)).toLocaleString()}` : ""}
                        {p.wire_ref ? ` · ref ${String(p.wire_ref)}` : ""}
                      </div>
                    </div>
                  ))}
                  {!dossier.payouts?.length && <p className="text-sm text-muted-foreground">No payout history.</p>}
                </div>
              </section>

              <section className="rounded-xl border p-3">
                <div className="mb-2 text-sm font-semibold">Classes</div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {(dossier.classes || []).map((c) => (
                    <div key={String(c.id)} className="rounded-lg border bg-background px-2.5 py-2 text-xs">
                      <div className="font-medium">
                        #{String(c.id)} · {String(c.title)} · {String(c.status)}
                      </div>
                      <div className="text-muted-foreground">
                        {String(c.schedule || "—")}
                        {c.price_gbp != null ? ` · £${Number(c.price_gbp).toFixed(2)}` : ""}
                      </div>
                    </div>
                  ))}
                  {!dossier.classes?.length && <p className="text-sm text-muted-foreground">No classes.</p>}
                </div>
              </section>

              <section className="rounded-xl border p-3">
                <div className="mb-2 text-sm font-semibold">Student payments</div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {(dossier.payments || []).map((p) => (
                    <div key={String(p.booking_id)} className="rounded-lg border bg-background px-2.5 py-2 text-xs">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">{String(p.student_name || "—")}</span>
                        <span
                          className={
                            p.payment_status === "Paid" ? "font-semibold text-emerald-700" : "font-semibold text-amber-700"
                          }
                        >
                          {String(p.payment_status)}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        {String(p.offering || "—")} · {money(String(p.currency || currency), p.amount)}
                      </div>
                    </div>
                  ))}
                  {!dossier.payments?.length && <p className="text-sm text-muted-foreground">No bookings.</p>}
                </div>
              </section>

              <section className="rounded-xl border p-3">
                <div className="mb-2 text-sm font-semibold">Sessions (live + finished)</div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {(dossier.sessions || []).map((s) => (
                    <div key={String(s.id)} className="rounded-lg border bg-background px-2.5 py-2 text-xs">
                      <div className="font-medium">
                        #{String(s.id)} · {String(s.title)} · {String(s.status)}
                      </div>
                      <div className="text-muted-foreground">
                        {s.started_at ? `Started ${new Date(String(s.started_at)).toLocaleString()}` : "Not started"}
                        {s.ended_at ? ` · ended ${new Date(String(s.ended_at)).toLocaleString()}` : ""}
                      </div>
                    </div>
                  ))}
                  {!dossier.sessions?.length && <p className="text-sm text-muted-foreground">No sessions.</p>}
                </div>
              </section>

              <section className="space-y-2 rounded-xl border p-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <MessageSquare className="h-4 w-4" /> Send message to tutor
                </div>
                <input
                  className="w-full rounded-md border px-3 py-2 text-sm"
                  placeholder="Title"
                  value={msgTitle}
                  onChange={(e) => setMsgTitle(e.target.value)}
                />
                <textarea
                  className="min-h-24 w-full rounded-md border px-3 py-2 text-sm"
                  placeholder="Message"
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                />
                <Button disabled={msgBusy} onClick={() => void sendMessage()}>
                  {msgBusy ? "Sending…" : "Send message"}
                </Button>
              </section>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Cashouts guide"
        description="Open a row for full history, then wire and mark paid."
      >
        <p>Open shows wallet, bank, all cashouts (including old paid), classes, student payments, and finished sessions.</p>
        <p>Export Excel from the list or from the open dossier.</p>
        <p>Send message notifies the tutor in-app, push, and email.</p>
        <p>Mark paid deducts from available wallet after you wire the money.</p>
      </GuideDrawer>
    </div>
  );
}
