import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Invoice } from "../../api/learning";
import { roleDashboard, openWebLink } from "../../api/roleDashboard";
import { userMessageFromError } from "../../api/client";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Card, Empty, ListItem, Title } from "../../components/ui";
import { ParentPayments } from "../parent/ParentPayments";

type Provider = "stripe" | "paypal" | "bank_wire";
const payable = (i: Invoice) => i.status === "Due" || i.status === "Overdue";
const amount = (i: Invoice) =>
  i.amount_label ||
  `${(i.currency || "GBP").toUpperCase()} ${Number(i.net_amount ?? i.amount_gbp).toFixed(2)}`;
export function InvoicePaymentsPanel({ invoices }: { invoices: Invoice[] }) {
  const { colors } = useTheme();
  const [detail, setDetail] = useState<number | "choose" | null>(null);
  const [methods, setMethods] = useState<
    { id: string; label: string }[] | null
  >(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const due = invoices.filter(payable);
  const invoice = invoices.find((i) => i.id === detail);
  useEffect(() => {
    let active = true;
    setErr("");
    setMethods(null);
    if (!invoice || !payable(invoice)) return;
    void roleDashboard
      .paymentMethods()
      .then((r) => {
        if (active)
          setMethods(
            r.providers.filter(
              (p) =>
                p.configured &&
                ["stripe", "paypal", "bank_wire"].includes(p.id),
            ),
          );
      })
      .catch((e) => {
        if (active)
          setErr(userMessageFromError(e, "Could not load payment options."));
      });
    return () => {
      active = false;
    };
  }, [invoice?.id, invoice?.status]);
  const totals = new Map<string, number>();
  for (const i of due) {
    const c = (i.currency || "GBP").toUpperCase();
    totals.set(c, (totals.get(c) || 0) + Number(i.net_amount ?? i.amount_gbp));
  }
  async function pay(id: number, provider: Provider) {
    setBusy(true);
    setErr("");
    try {
      const r = await roleDashboard.checkout(id, provider);
      await openWebLink(r.pay_url);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not open checkout."));
    } finally {
      setBusy(false);
    }
  }
  if (detail !== null)
    return (
      <View style={{ gap: 10 }}>
        <Button
          label="Back to payments"
          variant="secondary"
          disabled={busy}
          onPress={() => setDetail(null)}
        />
        <Title>{invoice?.invoice_no || "Choose an invoice"}</Title>
        <Card>
          {invoice ? (
            <ListItem
              title={invoice.description}
              subtitle={[invoice.student_name, invoice.status, amount(invoice)]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : (
            due.map((i) => (
              <ListItem
                key={i.id}
                title={i.description}
                subtitle={`${i.invoice_no} · ${amount(i)}`}
                onPress={() => setDetail(i.id)}
              />
            ))
          )}
        </Card>
        {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
        {invoice && payable(invoice) ? (
          <>
            {methods?.map((m) => (
              <Button
                key={m.id}
                label={m.label}
                disabled={busy}
                onPress={() => void pay(invoice.id, m.id as Provider)}
              />
            ))}
            {!methods?.length && !err ? (
              <Empty
                text={
                  methods
                    ? "No payment provider is configured."
                    : "Loading payment options…"
                }
              />
            ) : null}
          </>
        ) : null}
      </View>
    );
  return (
    <ParentPayments
      balance={
        Array.from(totals, ([c, n]) => `${c} ${n.toFixed(2)}`).join(" + ") ||
        "0.00"
      }
      balanceSub={due.length ? `${due.length} outstanding` : "Nothing due"}
      onPayNow={
        due.length
          ? () => setDetail(due.length === 1 ? due[0]!.id : "choose")
          : undefined
      }
      onOpenInvoice={(id) => setDetail(Number(id))}
      invoices={invoices.map((i) => ({
        id: String(i.id),
        title: i.description,
        sub: [i.invoice_no, i.school_name, i.student_name]
          .filter(Boolean)
          .join(" · "),
        chip: payable(i) ? amount(i) : i.status,
        paid: i.status === "Paid",
      }))}
    />
  );
}
