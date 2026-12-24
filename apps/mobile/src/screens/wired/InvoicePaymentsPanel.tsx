import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Invoice } from "../../api/learning";
import { roleDashboard, openWebLink } from "../../api/roleDashboard";
import { api, userMessageFromError } from "../../api/client";
import { listPayProviders, startPackCheckout } from "../../api/packCheckout";
import { selfStudyApi } from "../../api/selfStudy";
import { useAuth } from "../../auth/AuthContext";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Card, Empty, ListItem, Title } from "../../components/ui";
import { ParentPayments } from "../parent/ParentPayments";

type Provider = "stripe" | "paypal" | "bank_wire" | "simulate";
const payable = (i: Invoice) => i.status === "Due" || i.status === "Overdue";
const amount = (i: Invoice) =>
  i.amount_label ||
  `${(i.currency || "GBP").toUpperCase()} ${Number(i.net_amount ?? i.amount_gbp).toFixed(2)}`;

type LearnerRow = { id: number; name: string };
type PackRow = { id: number; title?: string; price_label?: string; kind?: string; marketplace_product_id?: number | null };
type HoursOut = {
  payment_reference?: string;
  amount_gbp?: number;
  pay_url?: string;
  bank?: { ready?: boolean; account_name?: string; sort_code?: string; account_number?: string; iban?: string; instructions?: string };
};

export function InvoicePaymentsPanel({ invoices }: { invoices: Invoice[] }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const [detail, setDetail] = useState<number | "choose" | null>(null);
  const [methods, setMethods] = useState<{ id: string; label: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const due = invoices.filter(payable);
  const [hoursMsg, setHoursMsg] = useState("");
  const [packs, setPacks] = useState<PackRow[]>([]);
  const [learners, setLearners] = useState<LearnerRow[]>([]);
  const [learnerId, setLearnerId] = useState<number | null>(null);
  const [hourPrice, setHourPrice] = useState<number | null>(null);
  const [hourMinutes, setHourMinutes] = useState<number | null>(null);
  const [payProviders, setPayProviders] = useState<{ id: string; label: string }[]>([]);
  const [packId, setPackId] = useState<number | null>(null);
  const [bank, setBank] = useState<HoursOut | null>(null);

  useEffect(() => {
    void selfStudyApi
      .parentChildren()
      .then((res) => {
        const rows = (res.children || []).map((row) => ({ id: row.learner.id, name: row.learner.display_name }));
        setLearners(rows);
        setLearnerId((cur) => cur ?? rows[0]?.id ?? null);
      })
      .catch(() => {
        setLearners([]);
        setLearnerId(null);
      });
    void api<{ packs: PackRow[] }>("/modules/ops/tutor-packs")
      .then((res) => setPacks(res.packs || []))
      .catch(() => setPacks([]));
    void listPayProviders()
      .then(setPayProviders)
      .catch(() => setPayProviders([]));
  }, []);

  useEffect(() => {
    if (!learnerId) {
      setHourMinutes(null);
      return;
    }
    void api<{ arabic_minutes?: number; arabic_hour_price_gbp?: number }>(`/modules/ops/billing/hours?learner_id=${learnerId}`)
      .then((row) => {
        setHourMinutes(row.arabic_minutes ?? 0);
        if (row.arabic_hour_price_gbp != null) setHourPrice(row.arabic_hour_price_gbp);
      })
      .catch(() => setHourMinutes(null));
  }, [learnerId]);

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
      const r = await roleDashboard.checkout(id, provider as "stripe" | "paypal" | "bank_wire");
      await openWebLink(r.pay_url);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not open checkout."));
    } finally {
      setBusy(false);
    }
  }

  async function buyHours(provider: Provider) {
    if (!learnerId) {
      setHoursMsg("Start Arabic self study for a child first.");
      return;
    }
    setBusy(true);
    setHoursMsg("");
    setBank(null);
    try {
      const row = await api<HoursOut>("/modules/ops/billing/hours", {
        method: "POST",
        body: JSON.stringify({ learner_id: learnerId, hours: 1, kind: "arabic", provider }),
      });
      if (row.pay_url) {
        await openWebLink(row.pay_url);
        setHoursMsg("Finish payment on the opened page. Hours are added after payment is confirmed.");
      } else {
        setBank(row);
        setHoursMsg(`${row.payment_reference || "Request ready"} · £${Number(row.amount_gbp || 0).toFixed(2)}`);
      }
    } catch (e) {
      setHoursMsg(userMessageFromError(e, "Could not start the hours payment."));
    } finally {
      setBusy(false);
    }
  }

  async function buyPack(productId: number, provider: Provider) {
    const email = (user?.email || "").trim();
    if (!email) {
      setHoursMsg("Account email is required to buy a pack.");
      return;
    }
    setBusy(true);
    setHoursMsg("");
    try {
      await startPackCheckout({
        productId,
        email,
        name: user?.full_name || email,
        provider,
      });
      setHoursMsg("Finish payment on the opened page.");
      setPackId(null);
    } catch (e) {
      setHoursMsg(userMessageFromError(e, "Could not buy this pack."));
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
    <View style={{ gap: 12 }}>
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
      <Card>
        <Title>Arabic self-study sessions</Title>
        <Text style={{ marginTop: 6, color: colors.muted }}>
          {hourPrice != null ? `£${hourPrice.toFixed(2)} per hour from the server.` : "Hours and price come from the server."}
          {hourMinutes != null ? ` Remaining: ${hourMinutes} minutes.` : ""}
        </Text>
        {learners.length ? (
          <View style={{ marginTop: 8, gap: 6 }}>
            {learners.map((row) => (
              <Button
                key={row.id}
                label={row.name}
                variant={learnerId === row.id ? "primary" : "secondary"}
                onPress={() => setLearnerId(row.id)}
              />
            ))}
          </View>
        ) : (
          <Text style={{ marginTop: 6 }}>Start Arabic self study for a child first.</Text>
        )}
        {hoursMsg ? <Text style={{ marginTop: 6 }}>{hoursMsg}</Text> : null}
        {bank?.bank?.ready ? (
          <Text style={{ marginTop: 6 }}>
            {[bank.bank.account_name, bank.bank.sort_code, bank.bank.account_number, bank.bank.iban, bank.bank.instructions]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        ) : bank ? (
          <Text style={{ marginTop: 6 }}>Bank transfer details are not ready yet.</Text>
        ) : null}
        <View style={{ marginTop: 10, gap: 8 }}>
          {payProviders.map((m) => (
            <Button
              key={m.id}
              label={`Buy 1 Arabic hour · ${m.label}`}
              variant="secondary"
              disabled={busy || !learnerId}
              onPress={() => void buyHours(m.id as Provider)}
            />
          ))}
          {!payProviders.length ? <Empty text="No payment provider is configured." /> : null}
        </View>
      </Card>
      <Card>
        <Title>Tutor packs</Title>
        {hoursMsg ? <Text style={{ marginTop: 6 }}>{hoursMsg}</Text> : null}
        {packs.length ? (
          packs.map((pack) => (
            <View key={pack.id} style={{ marginTop: 8 }}>
              <ListItem
                title={pack.title || pack.kind || "Tutor pack"}
                subtitle={pack.price_label || "Price from server"}
              />
              <Button
                label="Buy pack"
                variant="secondary"
                onPress={() => {
                  if (!pack.marketplace_product_id) {
                    setHoursMsg("This pack is not ready to buy.");
                    return;
                  }
                  setPackId(pack.marketplace_product_id);
                }}
              />
              {packId === pack.marketplace_product_id
                ? payProviders.map((m) => (
                    <Button
                      key={m.id}
                      label={m.label}
                      disabled={busy}
                      onPress={() => void buyPack(pack.marketplace_product_id!, m.id as Provider)}
                    />
                  ))
                : null}
            </View>
          ))
        ) : (
          <Empty text="No tutor packs listed yet." />
        )}
      </Card>
    </View>
  );
}
