import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi, type TutorOffering, type TutorProfit, type TutorPayoutRequest, type TutorBankDetails } from "../api/ops";
import { useI18n } from "../i18n";
import { TabletGrid } from "../layout/TabletSplit";
import { useTabletLayout } from "../layout/useTabletLayout";
import { useTheme } from "../theme/ThemeContext";
import { TutorCreateClassDrawer } from "./TutorCreateClassDrawer";
import { Button, Card, Chip, Empty, Eyebrow, Field, Hero, ListItem, Title } from "./ui";

type Mode = "classes" | "profit" | "cashout" | "bank";

export function FreelancerClassesPanel({ mode, onNavigate, onChanged }: { mode: Mode; onNavigate?: (mode:"bank"|"cashout")=>void; onChanged?: () => Promise<void> }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { isTablet, gap } = useTabletLayout();
  const styles = makeStyles(colors);
  const [rows, setRows] = useState<TutorOffering[]>([]);
  const [profit, setProfit] = useState<TutorProfit | null>(null);
  const [payouts, setPayouts] = useState<TutorPayoutRequest[]>([]);
  const [bank, setBank] = useState<TutorBankDetails>({});
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutNote, setPayoutNote] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [bankLoaded,setBankLoaded] = useState(false);
  const [editing, setEditing] = useState<TutorOffering | null>(null);
  const [bankForm, setBankForm] = useState({
    account_name: "",
    bank_name: "",
    sort_code: "",
    account_number: "",
    iban: "",
  });

  const load = useCallback(async () => {
    setError("");
    try {
      if (mode === "classes") {
        setRows(await opsApi.tutorOfferings());
        return;
      }
      const [p, profile] = await Promise.all([opsApi.tutorProfit(), opsApi.tutorProfile()]);
      setProfit(p);
      setPayouts(profile.payout_requests || []);
      setBank(profile.bank_details || {});
      setBankForm({
        account_name: profile.bank_details?.account_name || "",
        bank_name: profile.bank_details?.bank_name || "",
        sort_code: profile.bank_details?.sort_code || "",
        account_number: profile.bank_details?.account_number || "",
        iban: profile.bank_details?.iban || "",
      });
      setBankLoaded(true);
      if (mode === "cashout") setPayoutAmount(p.available_balance > 0 ? p.available_balance.toFixed(2) : "");
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    }
  }, [mode, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const requestPayout = async () => {
    const amount = Number(payoutAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("payout.need_amount"));
      return;
    }
    setBusy(true);
    setError("");
    setOk("");
    try {
      await opsApi.tutorPayoutRequest({ amount, note: payoutNote.trim() || undefined });
      setOk(t("payout.sent"));
      setPayoutNote("");
      await load();
      await onChanged?.();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const balance = profit ? `${profit.currency.toUpperCase()} ${profit.available_balance.toFixed(2)}` : "—";
  const saveBank = async () => {
    setBusy(true);
    setError("");
    setOk("");
    try {
      await opsApi.tutorProfilePatch({
        bank_details: {
          account_name: bankForm.account_name.trim() || null,
          bank_name: bankForm.bank_name.trim() || null,
          sort_code: bankForm.sort_code.trim() || null,
          account_number: bankForm.account_number.trim() || null,
          iban: bankForm.iban.trim() || null,
        },
      });
      setOk(t("profile.saved"));
      await load();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  if (mode === "bank") {
    return (
      <View>
        <Eyebrow>{t("nav.more")}</Eyebrow>
        <Title>{t("more.bank")}</Title>
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {ok ? <Text style={styles.ok}>{ok}</Text> : null}
        <Card style={{ marginTop: 12, gap: 8, padding: 12 }}>
          <Field label={t("profile.account_name")} value={bankForm.account_name} onChangeText={(v) => setBankForm((b) => ({ ...b, account_name: v }))} />
          <Field label={t("profile.bank_name")} value={bankForm.bank_name} onChangeText={(v) => setBankForm((b) => ({ ...b, bank_name: v }))} />
          <Field label={t("profile.sort_code")} value={bankForm.sort_code} onChangeText={(v) => setBankForm((b) => ({ ...b, sort_code: v }))} />
          <Field label={t("profile.account_number")} value={bankForm.account_number} onChangeText={(v) => setBankForm((b) => ({ ...b, account_number: v }))} />
          <Field label={t("profile.iban")} value={bankForm.iban} onChangeText={(v) => setBankForm((b) => ({ ...b, iban: v }))} />
          <Button label={busy ? t("common.loading") : t("profile.save")} disabled={!bankLoaded || busy} loading={busy} onPress={() => void saveBank()} />
        </Card>
      </View>
    );
  }

  if (mode === "cashout") {
    return (
      <View>
        <Eyebrow>{t("nav.more")}</Eyebrow>
        <Title>{t("more.cashout")}</Title>
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {ok ? <Text style={styles.ok}>{ok}</Text> : null}
        <View style={{ marginTop: 12 }}>
          <Hero
            role="teacher"
            privateTutor
            eyebrow="Available balance"
            title={balance}
          />
        </View>
        <Card style={{ marginTop: 14, gap: 8, padding: 12 }}>
          <ListItem
            title={t("more.bank")}
            subtitle={bank.account_name || bank.bank_name || "Add a payout account"}
            onPress={onNavigate ? () => onNavigate("bank") : undefined}
          />
          <Field label={t("payout.amount")} value={payoutAmount} onChangeText={setPayoutAmount} keyboardType="decimal-pad" />
          <Field label={t("payout.note")} value={payoutNote} onChangeText={setPayoutNote} multiline />
          <Button label={busy ? t("common.loading") : t("more.request_payout")} loading={busy}
            disabled={busy || !profit || !(Number(payoutAmount)>0 && Number(payoutAmount)<=profit.available_balance) || payouts.some(r => r.status === "Pending")}
            onPress={() => void requestPayout()} />
        </Card>
        <View style={{ marginTop: 18 }}>
          <Text style={styles.section}>{t("payout.history")}</Text>
          <Card>
            {payouts.map((r) => (
              <ListItem
                key={r.id}
                title={`${r.currency} ${Number(r.amount).toFixed(2)}`}
                subtitle={r.created_at?.slice(0, 16) || r.note || ""}
                right={<Chip tone={r.status === "Paid" ? "good" : "blue"}>{r.status}</Chip>}
              />
            ))}
            {!payouts.length ? <Empty text={t("common.empty")} /> : null}
          </Card>
        </View>
      </View>
    );
  }

  if (mode === "profit") {
    return (
      <View>
        <Eyebrow>{t("nav.more")}</Eyebrow>
        <Title>{t("more.profit_sales")}</Title>
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {ok ? <Text style={styles.ok}>{ok}</Text> : null}

        <Card style={styles.cashoutCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.muted}>Available to cash out</Text>
            <Text style={styles.cashAmt}>
              {balance}
            </Text>
          </View>
          {onNavigate ? <Button label={t("more.cashout")} onPress={() => onNavigate("cashout")}/> : null}
        </Card>

        <View style={{ marginTop: 14 }}>
          <Hero
            role="teacher"
            privateTutor
            eyebrow="Net earnings"
            title={profit ? `${profit.currency.toUpperCase()} ${profit.net_total.toFixed(2)}` : "—"}
            subtitle={`${profit?.confirmed_bookings ?? 0} confirmed · ${profit?.pending_bookings ?? 0} pending`}
          />
        </View>

        <View style={{ marginTop: 18 }}>
          <Text style={styles.section}>{t("freelancer.by_class")}</Text>
          <Card>
            {(profit?.by_offering || []).map((o) => (
              <ListItem
                key={o.title}
                title={o.title}
                subtitle={`${o.confirmed} confirmed`}
                right={<Text style={styles.amt}>{o.amount.toFixed(2)}</Text>}
              />
            ))}
            {!profit?.by_offering?.length ? <Empty text={t("common.empty")} /> : null}
          </Card>
        </View>
      </View>
    );
  }

  const listed = rows.filter((r) => r.status === "Live");

  return (
    <View>
      <View style={styles.marketHead}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Marketplace</Eyebrow>
          <Title>Sell classes</Title>
        </View>
        <Button
          label="+ List"
          onPress={() => {
            setEditing(null);
            setCreateOpen(true);
          }}
        />
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Text style={styles.hint}>How parents and students see your listings.</Text>

      <TabletGrid style={isTablet ? { marginTop: 8, gap } : undefined} minChildWidth={300}>
        {listed.map((o) => (
          <Card key={o.id} style={isTablet ? {...styles.listingCard,...styles.listingCardTablet} : styles.listingCard}>
            <View style={styles.listingRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.listingTitle}>{o.title}</Text>
                <Text style={styles.hint}>
                  {[o.level, o.mode, o.schedule || o.start_time].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={styles.price}>{o.price_gbp != null ? `£${o.price_gbp}` : "—"}</Text>
            </View>
            <Text style={styles.hint}>
              {(o.capacity ?? 0) - (o.confirmed ?? o.students ?? 0) > 0
                ? `${(o.capacity ?? 0) - (o.confirmed ?? o.students ?? 0)} seats left`
                : o.capacity
                  ? "Fully booked"
                  : "Listed"}
            </Text>
            <Button
              label="Edit"
              variant="secondary"
              onPress={() => {
                setEditing(o);
                setCreateOpen(true);
              }}
            />
          </Card>
        ))}
      </TabletGrid>
      {!listed.length ? <Empty text="Nothing listed yet." /> : null}

      <TutorCreateClassDrawer
        open={createOpen}
        editing={editing}
        onClose={() => {
          setCreateOpen(false);
          setEditing(null);
        }}
        onCreated={() => void load()}
      />
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    err: { marginTop: 8, color: colors.rose, fontSize: 13 },
    ok: { marginTop: 8, color: colors.good, fontSize: 13, fontWeight: "600" },
    hint: { marginTop: 6, color: colors.muted, fontSize: 12 },
    muted: { color: colors.muted, fontSize: 12 },
    section: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink, marginBottom: 10 },
    amt: { fontWeight: "700", color: colors.ink },
    price: { fontWeight: "800", fontSize: 18, color: colors.ink },
    cashoutCard: {
      marginTop: 12,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    cashAmt: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 24, color: colors.ink, marginTop: 4 },
    marketHead: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
    listingCard: { marginTop: 12, gap: 6 },
    listingCardTablet: { marginTop: 0, flex: 1 },
    listingRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    listingTitle: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink },
  });
}
