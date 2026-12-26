import { CreditCard, Landmark, Repeat } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Invoice } from "../../api/learning";
import { roleDashboard, openWebLink } from "../../api/roleDashboard";
import { api, userMessageFromError } from "../../api/client";
import { opsApi, type ParentBooking } from "../../api/ops";
import { listPayProviders, startPackCheckout } from "../../api/packCheckout";
import { selfStudyApi } from "../../api/selfStudy";
import { useAuth } from "../../auth/AuthContext";
import { useI18n } from "../../i18n";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Card, Empty, ListItem, Title } from "../../components/ui";
import { ParentPayments } from "../parent/ParentPayments";

type Provider = "stripe" | "paypal" | "bank_wire" | "simulate";
const payable = (i: Invoice) => i.status === "Due" || i.status === "Overdue";
function statusLabel(status: string, t: (key: string) => string) {
  if (status === "Due") return t("parent.status_due");
  if (status === "Overdue") return t("parent.status_overdue");
  if (status === "Paid") return t("parent.status_paid");
  return status;
}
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
  const { t, isRtl } = useI18n();
  const { user } = useAuth();
  const [bankPay, setBankPay] = useState<{
    ready?: boolean;
    account_name?: string;
    bank_name?: string;
    sort_code?: string;
    account_number?: string;
    iban?: string;
    bic?: string;
    instructions?: string;
    reference?: string;
  } | null>(null);
  const [detail, setDetail] = useState<number | "choose" | null>(null);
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
  const [classBookings, setClassBookings] = useState<ParentBooking[]>([]);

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
    void opsApi
      .parentBookings()
      .then((rows) => setClassBookings(rows.filter((row) => row.status === "AwaitingPayment" || row.payment?.status === "awaiting")))
      .catch(() => setClassBookings([]));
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
  const totals = new Map<string, number>();
  for (const i of due) {
    const c = (i.currency || "GBP").toUpperCase();
    totals.set(c, (totals.get(c) || 0) + Number(i.net_amount ?? i.amount_gbp));
  }
  async function pay(id: number, provider: Provider) {
    setBusy(true);
    setErr("");
    setBankPay(null);
    try {
      const r = await roleDashboard.checkout(id, provider as "stripe" | "paypal" | "bank_wire");
      if (provider === "bank_wire") {
        const bank = r.bank;
        const ready = Boolean(
          bank?.ready && (bank.account_name || bank.account_number || bank.iban),
        );
        setBankPay(ready && bank ? bank : null);
        if (!ready) setErr(t("parent.bank_not_ready"));
        return;
      }
      await openWebLink(r.pay_url);
    } catch (e) {
      setErr(userMessageFromError(e, t("parent.checkout_fail")));
    } finally {
      setBusy(false);
    }
  }

  async function buyHours(provider: Provider) {
    if (!learnerId) {
      setHoursMsg(t("parent.hours_need_self"));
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
        setHoursMsg(t("parent.hours_finish"));
      } else {
        setBank(row);
        setHoursMsg(`${row.payment_reference || t("parent.pay_reference")} · £${Number(row.amount_gbp || 0).toFixed(2)}`);
      }
    } catch (e) {
      setHoursMsg(userMessageFromError(e, t("parent.hours_fail")));
    } finally {
      setBusy(false);
    }
  }

  async function buyPack(productId: number, provider: Provider) {
    const email = (user?.email || "").trim();
    if (!email) {
      setHoursMsg(t("parent.pack_email"));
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
      setHoursMsg(t("parent.pack_finish"));
      setPackId(null);
    } catch (e) {
      setHoursMsg(userMessageFromError(e, t("parent.pack_fail")));
    } finally {
      setBusy(false);
    }
  }

  if (detail !== null)
    return (
      <View style={{ gap: 10 }}>
        <Button
          label={t("parent.back_payments")}
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setBankPay(null);
            setDetail(null);
          }}
        />
        <Title>{invoice?.invoice_no || t("parent.choose_invoice")}</Title>
        <Card>
          {invoice ? (
            <ListItem
              title={invoice.description}
              subtitle={[invoice.student_name, statusLabel(invoice.status, t), amount(invoice)]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : (
            due.map((i) => (
              <ListItem
                key={i.id}
                title={i.description}
                subtitle={`${i.invoice_no} · ${amount(i)}`}
                onPress={() => {
                  setBankPay(null);
                  setDetail(i.id);
                }}
              />
            ))
          )}
        </Card>
        {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
        {invoice && payable(invoice) ? (
          <>
            <View
              style={{
                borderRadius: 20,
                borderWidth: 1.5,
                borderColor: colors.brand,
                backgroundColor: colors.brandSoft,
                padding: 14,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: isRtl ? "row-reverse" : "row", alignItems: "center", gap: 12 }}>
                <View style={{ width: 52, height: 52, borderRadius: 18, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
                  <Landmark size={26} color={colors.brand} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16, textAlign: isRtl ? "right" : "left" }}>{t("parent.pay_bank")}</Text>
                  <Text style={{ color: colors.muted, marginTop: 2, textAlign: isRtl ? "right" : "left" }}>{t("parent.bank_details")}</Text>
                </View>
              </View>
              <Button label={t("parent.pay")} disabled={busy} loading={busy} onPress={() => void pay(invoice.id, "bank_wire")} />
            </View>
            {bankPay ? (
              <Card>
                <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{t("parent.bank_details")}</Text>
                <Text style={{ color: colors.muted, marginTop: 4, textAlign: isRtl ? "right" : "left" }}>{t("parent.pay_bank")}</Text>
                {[
                  [t("parent.bank_account_name"), bankPay.account_name],
                  [t("parent.bank_name"), bankPay.bank_name],
                  [t("parent.bank_sort_code"), bankPay.sort_code],
                  [t("parent.bank_account_number"), bankPay.account_number],
                  [t("parent.bank_iban"), bankPay.iban],
                  [t("parent.bank_bic"), bankPay.bic],
                ]
                  .filter((row) => row[1])
                  .map(([label, value]) => (
                    <Text key={label} style={{ color: colors.ink, marginTop: 6, textAlign: isRtl ? "right" : "left" }}>
                      {label}: {value}
                    </Text>
                  ))}
                {bankPay.instructions ? (
                  <Text style={{ color: colors.muted, marginTop: 8, textAlign: isRtl ? "right" : "left" }}>
                    {bankPay.instructions}
                  </Text>
                ) : null}
                {bankPay.reference ? (
                  <Text style={{ color: colors.muted, marginTop: 8, textAlign: isRtl ? "right" : "left" }}>
                    {t("parent.pay_reference")}: {bankPay.reference}
                  </Text>
                ) : null}
              </Card>
            ) : null}
            {[
              { label: t("parent.pay_card"), mark: "card" as const },
              { label: t("parent.pay_paypal"), mark: "paypal" as const },
              { label: t("parent.pay_direct"), mark: "direct" as const },
            ].map((method) => (
              <View
                key={method.mark}
                pointerEvents="none"
                style={{
                  opacity: 0.48,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: colors.line,
                  backgroundColor: colors.panel,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  flexDirection: isRtl ? "row-reverse" : "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" }}>
                  {method.mark === "card" ? <CreditCard size={22} color={colors.ink} strokeWidth={1.9} /> : null}
                  {method.mark === "direct" ? <Repeat size={22} color={colors.ink} strokeWidth={1.9} /> : null}
                  {method.mark === "paypal" ? (
                    <Text style={{ fontWeight: "900", color: "#003087", fontSize: 13 }}>
                      Pay<Text style={{ color: "#009cde" }}>Pal</Text>
                    </Text>
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{method.label}</Text>
                  <Text style={{ color: colors.muted, marginTop: 2, textAlign: isRtl ? "right" : "left" }}>{t("parent.pay_disabled")}</Text>
                </View>
              </View>
            ))}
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
      balanceSub={due.length ? t("parent.outstanding_n").replace("{n}", String(due.length)) : t("parent.nothing_due")}
      labels={{
        eyebrow: t("parent.family_finance"),
        title: t("nav.payments"),
        outstanding: t("parent.outstanding"),
        payNow: t("parent.pay_now"),
        invoices: t("parent.invoices"),
      }}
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
        chip: payable(i) ? amount(i) : statusLabel(i.status, t),
        paid: i.status === "Paid",
      }))}
    />
      <Card>
        <Title>{t("parent.booking_pay")}</Title>
        <Text style={{ marginTop: 6, color: colors.muted }}>{t("parent.pay_booking")}</Text>
        {classBookings.length ? (
          classBookings.map((row) => (
            <View key={row.id} style={{ marginTop: 8, gap: 6 }}>
              <ListItem
                title={`${row.student_name} · ${row.offering}`}
                subtitle={`${row.payment?.payment_reference || ""} · £${Number(row.payment?.amount_gbp || row.price_gbp || 0).toFixed(2)}`}
              />
              {row.pay_url || row.payment?.pay_url ? (
                <Button
                  label={t("parent.booking_pay")}
                  onPress={() => {
                    void openWebLink(row.pay_url || row.payment?.pay_url).catch((e) => setErr(userMessageFromError(e, t("common.error"))));
                  }}
                />
              ) : null}
            </View>
          ))
        ) : (
          <Empty text={t("parent.booking_waiting")} />
        )}
      </Card>
      <Card>
        <Title>{t("parent.hours_title")}</Title>
        <Text style={{ marginTop: 6, color: colors.muted }}>
          {hourPrice != null ? t("parent.hours_price").replace("{price}", hourPrice.toFixed(2)) : t("parent.hours_from_server")}
          {hourMinutes != null ? ` ${t("parent.hours_left").replace("{n}", String(hourMinutes))}` : ""}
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
          <Text style={{ marginTop: 6 }}>{t("parent.hours_need_self")}</Text>
        )}
        {hoursMsg ? <Text style={{ marginTop: 6 }}>{hoursMsg}</Text> : null}
        {bank?.bank?.ready ? (
          <Text style={{ marginTop: 6 }}>
            {[bank.bank.account_name, bank.bank.sort_code, bank.bank.account_number, bank.bank.iban, bank.bank.instructions]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        ) : bank ? (
          <Text style={{ marginTop: 6 }}>{t("parent.bank_not_ready")}</Text>
        ) : null}
        <View style={{ marginTop: 10, gap: 8 }}>
          {payProviders.map((m) => (
            <Button
              key={m.id}
              label={t("parent.hours_buy").replace("{method}", m.label)}
              variant="secondary"
              disabled={busy || !learnerId}
              onPress={() => void buyHours(m.id as Provider)}
            />
          ))}
          {!payProviders.length ? <Empty text={t("parent.hours_none")} /> : null}
        </View>
      </Card>
      <Card>
        <Title>{t("parent.packs_title")}</Title>
        {hoursMsg ? <Text style={{ marginTop: 6 }}>{hoursMsg}</Text> : null}
        {packs.length ? (
          packs.map((pack) => (
            <View key={pack.id} style={{ marginTop: 8 }}>
              <ListItem
                title={pack.title || pack.kind || "Tutor pack"}
                subtitle={pack.price_label || t("parent.pack_price")}
              />
              <Button
                label={t("parent.pack_buy")}
                variant="secondary"
                onPress={() => {
                  if (!pack.marketplace_product_id) {
                    setHoursMsg(t("parent.pack_not_ready"));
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
          <Empty text={t("parent.packs_empty")} />
        )}
      </Card>
    </View>
  );
}
