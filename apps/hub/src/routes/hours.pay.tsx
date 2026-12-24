import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { PageShell } from "@/components/site/SiteHeader";

export const Route = createFileRoute("/hours/pay")({
  validateSearch: (s: Record<string, unknown>) => ({
    order: typeof s.order === "string" ? s.order : typeof s.order === "number" ? String(s.order) : undefined,
    provider: typeof s.provider === "string" ? s.provider : undefined,
    status: typeof s.status === "string" ? s.status : undefined,
    ref: typeof s.ref === "string" ? s.ref : undefined,
    session_id: typeof s.session_id === "string" ? s.session_id : undefined,
  }),
  head: () => ({ meta: [{ title: "Hours payment — Madrasti" }] }),
  component: HoursPayPage,
});

function HoursPayPage() {
  const search = Route.useSearch();
  const [message, setMessage] = useState("Confirming payment…");
  const [ok, setOk] = useState(false);

  useEffect(() => {
    const requestId = Number(search.order);
    if (!requestId || !search.provider) {
      setMessage("Missing hours request or provider");
      return;
    }
    if (search.status === "cancel") {
      setMessage("Payment cancelled");
      return;
    }

    void (async () => {
      try {
        const token = getAccessToken();
        const res = await fetch(`${API_BASE}/modules/ops/billing/hours/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            request_id: requestId,
            provider: search.provider,
            payment_ref: search.ref,
            session_id: search.session_id,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Confirm failed (${res.status})`);
        setOk(true);
        setMessage(data.status === "received" ? "Hours added" : data.message || "Payment confirmed");
        toast.success("Hours added");
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Payment confirm failed");
      }
    })();
  }, [search]);

  return (
    <PageShell>
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-3xl font-extrabold">{ok ? "Hours payment complete" : "Hours payment"}</h1>
        <p className="mt-3 text-muted-foreground">{message}</p>
        <Button asChild className="mt-6">
          <Link to="/dashboard/$page" params={{ page: "payments" }} search={{}}>
            Back to payments
          </Link>
        </Button>
      </div>
    </PageShell>
  );
}
