import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { PageShell } from "@/components/site/SiteHeader";

export const Route = createFileRoute("/fees/pay")({
  validateSearch: (s: Record<string, unknown>) => ({
    order: typeof s.order === "string" ? s.order : typeof s.order === "number" ? String(s.order) : undefined,
    provider: typeof s.provider === "string" ? s.provider : undefined,
    status: typeof s.status === "string" ? s.status : undefined,
    ref: typeof s.ref === "string" ? s.ref : undefined,
    session_id: typeof s.session_id === "string" ? s.session_id : undefined,
  }),
  head: () => ({ meta: [{ title: "Fee payment — Madrasti" }] }),
  component: FeePayPage,
});

function FeePayPage() {
  const search = Route.useSearch();
  const [message, setMessage] = useState("Confirming payment…");
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const orderId = Number(search.order);
    if (!orderId || !search.provider) {
      setMessage("Missing invoice or provider");
      return;
    }
    if (search.status === "cancel") {
      setMessage("Payment cancelled");
      return;
    }

    void (async () => {
      try {
        const res = await fetch(`${API_BASE}/modules/fees/payments/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            order_id: orderId,
            provider: search.provider,
            payment_ref: search.ref,
            session_id: search.session_id,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || `Confirm failed (${res.status})`);
        setOk(true);
        setMessage(data.message || `${data.invoice_no || "Invoice"} paid`);
        toast.success(data.message || "Paid");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Payment confirm failed");
      }
    })();
  }, [search]);

  return (
    <PageShell>
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-3xl font-extrabold">{ok ? "Fee payment complete" : "Fee payment"}</h1>
        <p className="mt-3 text-muted-foreground">{message}</p>
        <Button asChild className="mt-6">
          <Link to="/dashboard/$page" params={{ page: "payments" }}>
            Back to payments
          </Link>
        </Button>
      </div>
    </PageShell>
  );
}
