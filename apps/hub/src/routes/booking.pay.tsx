import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { PageShell } from "@/components/site/SiteHeader";
import { tx, useLang } from "@/lib/i18n";

type Bank = {
  ready?: boolean;
  account_name?: string;
  bank_name?: string;
  sort_code?: string;
  account_number?: string;
  iban?: string;
  bic?: string;
  instructions?: string;
};

type Payment = {
  status?: string;
  amount_gbp?: number;
  payment_reference?: string;
  student_name?: string;
  offering?: string;
  booking_status?: string;
  bank?: Bank | null;
};

export const Route = createFileRoute("/booking/pay")({
  validateSearch: (s: Record<string, unknown>) => ({
    id: typeof s.id === "string" ? s.id : typeof s.id === "number" ? String(s.id) : undefined,
  }),
  head: () => ({ meta: [{ title: "Class payment — Madrasti" }] }),
  component: BookingPayPage,
});

function BookingPayPage() {
  useLang();
  const search = Route.useSearch();
  const [payment, setPayment] = useState<Payment | null>(null);
  const [message, setMessage] = useState(tx("Loading payment details…", "جارٍ تحميل تفاصيل الدفع…"));

  useEffect(() => {
    const bookingId = Number(search.id);
    if (!bookingId) {
      setMessage(tx("Missing booking.", "الحجز غير موجود."));
      return;
    }
    const token = getAccessToken();
    if (!token) {
      setMessage(tx("Sign in as the parent to pay this class.", "سجّل الدخول كولي أمر لدفع هذا الصف."));
      return;
    }
    void fetch(`${API_BASE}/modules/ops/parent/bookings/${bookingId}/payment`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Could not load payment.", "تعذّر تحميل الدفع."));
        setPayment(data as Payment);
        setMessage("");
      })
      .catch((e) => setMessage(e instanceof Error ? e.message : tx("Could not load payment.", "تعذّر تحميل الدفع.")));
  }, [search.id]);

  const bank = payment?.bank;
  const paid = payment?.status === "received" || payment?.booking_status === "Confirmed";

  return (
    <PageShell>
      <div className="mx-auto max-w-lg space-y-4 px-6 py-16">
        <h1 className="text-3xl font-extrabold">{paid ? tx("Class payment confirmed", "تم تأكيد دفع الصف") : tx("Pay Madrasti for this class", "ادفع لمدرستي لهذا الصف")}</h1>
        {message ? <p className="text-muted-foreground">{message}</p> : null}
        {payment ? (
          <div className="space-y-3 rounded-2xl border bg-card p-5 text-sm">
            <p>
              {payment.student_name || tx("Student", "الطالب")} · {payment.offering || tx("Class", "الصف")}
            </p>
            <p className="text-2xl font-bold" dir="ltr">
              £{Number(payment.amount_gbp || 0).toFixed(2)}
            </p>
            <p>
              {tx("Payment reference", "مرجع الدفع")}: <b dir="ltr">{payment.payment_reference}</b>
            </p>
            {paid ? (
              <p>{tx("Madrasti confirmed this payment. The student is registered.", "أكدت مدرستي هذا الدفع. تم تسجيل الطالب.")}</p>
            ) : bank?.ready ? (
              <div className="space-y-1">
                <p>{tx("Transfer to the Madrasti account. Do not pay the tutor.", "حوّل إلى حساب مدرستي. لا تدفع للمعلم.")}</p>
                {bank.account_name ? <p>{bank.account_name}</p> : null}
                {bank.bank_name ? <p>{bank.bank_name}</p> : null}
                {bank.sort_code ? <p dir="ltr">{bank.sort_code}</p> : null}
                {bank.account_number ? <p dir="ltr">{bank.account_number}</p> : null}
                {bank.iban ? <p dir="ltr">{bank.iban}</p> : null}
                {bank.bic ? <p dir="ltr">{bank.bic}</p> : null}
                {bank.instructions ? <p className="text-muted-foreground">{bank.instructions}</p> : null}
                <p className="text-muted-foreground">
                  {tx("The student is registered after Madrasti marks this transfer received.", "يُسجَّل الطالب بعد أن تسجّل مدرستي استلام التحويل.")}
                </p>
              </div>
            ) : (
              <p>{tx("Bank transfer details are not ready yet.", "تفاصيل التحويل البنكي غير جاهزة بعد.")}</p>
            )}
          </div>
        ) : null}
        <Button asChild>
          <Link to="/dashboard/$page" params={{ page: "payments" }} search={{}}>
            {tx("Back to payments", "العودة إلى المدفوعات")}
          </Link>
        </Button>
      </div>
    </PageShell>
  );
}
