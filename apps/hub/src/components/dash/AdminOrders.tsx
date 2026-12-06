import { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Download, RefreshCw, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminPager } from "@/components/dash/AdminPager";
import { adminApi, downloadCsv, fmtDate, qs, type Paged } from "@/lib/admin-api";

type Order = {
  id: number;
  buyer_name: string;
  buyer_email: string;
  product: string;
  stock: number | null;
  quantity: number;
  total: number;
  status: "pending" | "paid" | "cancelled" | "refunded";
  payment_provider: string | null;
  payment_ref: string | null;
  paid_at: string | null;
  created_at: string | null;
  can_refund_online: boolean;
};
type OrdersPage = Paged<Order> & { counts: Record<string, number> };
type Action = { kind: "paid" | "cancel" | "refund"; order: Order };

const STATUS_STYLE: Record<Order["status"], string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-slate-200 text-slate-700",
  refunded: "bg-violet-100 text-violet-800",
};
const METHOD: Record<string, string> = {
  stripe: "Card (Stripe)",
  paypal: "PayPal",
  bank_wire: "Bank transfer",
  simulate: "Test payment",
};

export function AdminOrders() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OrdersPage | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [refundMode, setRefundMode] = useState<"online" | "manual">("online");
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);
  const pageSize = 25;

  const load = useCallback(async () => {
    try {
      setData(await adminApi<OrdersPage>(`/admin/orders${qs({ q, status, page, page_size: pageSize })}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load orders");
    }
  }, [q, status, page]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(t);
  }, [load]);

  const open = (kind: Action["kind"], order: Order) => {
    setAction({ kind, order });
    setReference(order.payment_ref || "");
    setNote("");
    setRefundMode(order.can_refund_online ? "online" : "manual");
    setRestock(true);
  };

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    const { kind, order } = action;
    try {
      if (kind === "paid") {
        await adminApi(`/admin/orders/${order.id}/mark-paid`, {
          method: "POST",
          body: { reference: reference.trim() || null, note: note.trim() || null },
        });
        toast.success(`Order #${order.id} marked paid — receipt emailed to ${order.buyer_email}`);
      } else if (kind === "cancel") {
        await adminApi(`/admin/orders/${order.id}/cancel`, { method: "POST", body: { note: note.trim() || null } });
        toast.success(`Order #${order.id} cancelled`);
      } else {
        await adminApi(`/admin/orders/${order.id}/refund`, {
          method: "POST",
          body: { mode: refundMode, restock, note: note.trim() || null },
        });
        toast.success(refundMode === "online" ? `Refund sent through ${METHOD[order.payment_provider || ""] || "provider"}` : "Refund recorded");
      }
      setAction(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const counts = data?.counts || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Orders</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Shop orders. Mark bank transfers as paid, cancel unpaid orders and refund paid ones.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              void downloadCsv(`/admin/orders/export.csv${qs({ q, status })}`, "madrasti-orders.csv").catch((e) =>
                toast.error(e instanceof Error ? e.message : "Export failed"),
              )
            }
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["", "pending", "paid", "refunded", "cancelled"] as const).map((s) => (
          <button
            key={s || "all"}
            type="button"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={`rounded-xl px-3 py-1.5 text-sm font-semibold capitalize ${
              status === s ? "bg-primary text-primary-foreground" : "border bg-card hover:bg-muted"
            }`}
          >
            {s || "All"}
            {s ? ` (${counts[s] || 0})` : ""}
          </button>
        ))}
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border bg-card px-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Order #, buyer, email or reference"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Order</th>
              <th className="px-3 py-2">Buyer</th>
              <th className="px-3 py-2">Product</th>
              <th className="px-3 py-2">Total</th>
              <th className="px-3 py-2">Payment</th>
              <th className="px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((o) => (
              <tr key={o.id} className="border-b align-top last:border-0">
                <td className="px-3 py-2">
                  <div className="font-medium">#{o.id}</div>
                  <div className="text-xs text-muted-foreground">{fmtDate(o.created_at, true)}</div>
                </td>
                <td className="px-3 py-2">
                  <div>{o.buyer_name}</div>
                  <div className="text-xs text-muted-foreground">{o.buyer_email}</div>
                </td>
                <td className="px-3 py-2">
                  {o.product} × {o.quantity}
                  {o.stock != null ? <div className="text-xs text-muted-foreground">{o.stock} in stock</div> : null}
                </td>
                <td className="px-3 py-2 font-medium">£{o.total.toFixed(2)}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[o.status]}`}>
                    {o.status}
                  </span>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {METHOD[o.payment_provider || ""] || o.payment_provider || "—"}
                    {o.payment_ref ? ` · ${o.payment_ref.slice(0, 24)}` : ""}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {o.status === "pending" ? (
                      <>
                        <Button size="sm" variant="outline" onClick={() => open("paid", o)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark paid
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => open("cancel", o)}>
                          <Ban className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      </>
                    ) : null}
                    {o.status === "paid" ? (
                      <Button size="sm" variant="outline" onClick={() => open("refund", o)}>
                        <RotateCcw className="h-3.5 w-3.5" /> Refund
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {data && !data.items.length ? (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-muted-foreground">
                  No orders.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {data ? <AdminPager page={page} pageSize={pageSize} total={data.total} onPage={setPage} /> : null}

      <Dialog open={action != null} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent>
          {action ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {action.kind === "paid"
                    ? `Mark order #${action.order.id} as paid`
                    : action.kind === "cancel"
                      ? `Cancel order #${action.order.id}`
                      : `Refund order #${action.order.id}`}
                </DialogTitle>
                <DialogDescription>
                  {action.order.buyer_name} · {action.order.product} × {action.order.quantity} · £{action.order.total.toFixed(2)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                {action.kind === "paid" ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Use this when the money arrived another way (for example a bank transfer). Stock is taken and the buyer
                      gets the payment receipt by email.
                    </p>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-muted-foreground">Bank / payment reference</span>
                      <input
                        className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                      />
                    </label>
                  </>
                ) : null}
                {action.kind === "refund" ? (
                  <>
                    <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                      <input
                        type="radio"
                        className="mt-1"
                        checked={refundMode === "online"}
                        disabled={!action.order.can_refund_online}
                        onChange={() => setRefundMode("online")}
                      />
                      <span>
                        <b>Refund through {METHOD[action.order.payment_provider || ""] || "the provider"}</b>
                        <br />
                        <span className="text-xs text-muted-foreground">
                          {action.order.can_refund_online
                            ? "The money goes back to the buyer's card or PayPal automatically."
                            : "Not available for this payment method."}
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                      <input type="radio" className="mt-1" checked={refundMode === "manual"} onChange={() => setRefundMode("manual")} />
                      <span>
                        <b>I refunded it myself</b>
                        <br />
                        <span className="text-xs text-muted-foreground">Only records the refund (for example a bank transfer back).</span>
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
                      Put {action.order.quantity} back in stock
                    </label>
                  </>
                ) : null}
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Note for the activity log (optional)</span>
                  <input
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setAction(null)}>
                  Back
                </Button>
                <Button
                  variant={action.kind === "paid" ? "default" : "destructive"}
                  disabled={busy}
                  onClick={() => void submit()}
                >
                  {action.kind === "paid" ? "Mark paid" : action.kind === "cancel" ? "Cancel order" : "Refund"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
