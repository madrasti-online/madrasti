import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { api, userMessageFromError } from "../api/client";
import { opsApi, type TutorOffering, type TutorProfit, type TutorPayoutRequest } from "../api/ops";
import { useI18n } from "../i18n";
import { colors } from "../theme/colors";
import { Button, Card, Chip, Empty, Eyebrow, Field, ListItem, Title } from "./ui";

export function FreelancerClassesPanel({ mode }: { mode: "classes" | "profit" }) {
  const { t } = useI18n();
  const [rows, setRows] = useState<TutorOffering[]>([]);
  const [profit, setProfit] = useState<TutorProfit | null>(null);
  const [payouts, setPayouts] = useState<TutorPayoutRequest[]>([]);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutNote, setPayoutNote] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "",
    level: "",
    mode: "online",
    price_gbp: "",
    schedule: "",
  });

  const load = useCallback(async () => {
    setError("");
    try {
      if (mode === "profit") {
        const [p, profile] = await Promise.all([opsApi.tutorProfit(), opsApi.tutorProfile()]);
        setProfit(p);
        setPayouts(profile.payout_requests || []);
        if (!payoutAmount && p.estimated_total > 0) {
          setPayoutAmount(String(p.estimated_total.toFixed(2)));
        }
        return;
      }
      setRows(await opsApi.tutorOfferings());
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    }
  }, [mode, payoutAmount, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      await api("/modules/ops/tutor/offerings", {
        method: "POST",
        body: JSON.stringify({
          title: form.title.trim(),
          level: form.level.trim() || null,
          mode: form.mode,
          price_gbp: form.price_gbp ? Number(form.price_gbp) : null,
          schedule: form.schedule.trim() || null,
          status: "Live",
        }),
      });
      setForm({ title: "", level: "", mode: "online", price_gbp: "", schedule: "" });
      await load();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const requestPayout = async () => {
    const amount = Number(payoutAmount);
    if (!amount || amount <= 0) {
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
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  if (mode === "profit") {
    return (
      <View>
        <Eyebrow>{t("more.profit")}</Eyebrow>
        <Title>{t("freelancer.profit_title")}</Title>
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {ok ? <Text style={styles.ok}>{ok}</Text> : null}
        <Card style={{ marginTop: 14 }}>
          <ListItem
            title={`${profit?.currency || "GBP"} ${profit?.estimated_total?.toFixed?.(2) ?? "0.00"}`}
            subtitle={t("freelancer.estimated_earnings")}
            right={<Chip tone="good">{String(profit?.confirmed_bookings ?? 0)}</Chip>}
          />
          <ListItem title={t("freelancer.pending_bookings")} subtitle={String(profit?.pending_bookings ?? 0)} />
        </Card>

        <View style={{ marginTop: 18 }}>
          <Text style={styles.section}>{t("more.request_payout")}</Text>
          <Card>
            <Field
              label={t("payout.amount")}
              value={payoutAmount}
              onChangeText={setPayoutAmount}
              keyboardType="decimal-pad"
            />
            <Field label={t("payout.note")} value={payoutNote} onChangeText={setPayoutNote} multiline />
            <Button
              label={busy ? t("common.loading") : t("more.request_payout")}
              loading={busy}
              onPress={() => void requestPayout()}
            />
            <Text style={styles.hint}>{t("payout.bank_hint")}</Text>
          </Card>
        </View>

        {payouts.length ? (
          <View style={{ marginTop: 18 }}>
            <Text style={styles.section}>{t("payout.history")}</Text>
            <Card>
              {payouts.map((r) => (
                <ListItem
                  key={r.id}
                  title={`${r.currency} ${Number(r.amount).toFixed(2)}`}
                  subtitle={r.created_at?.slice(0, 16) || r.note || ""}
                  right={<Chip tone={r.status === "Paid" ? "good" : "amber"}>{r.status}</Chip>}
                />
              ))}
            </Card>
          </View>
        ) : null}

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

  return (
    <View>
      <Eyebrow>{t("nav.classes")}</Eyebrow>
      <Title>{t("freelancer.my_classes")}</Title>
      {error ? <Text style={styles.err}>{error}</Text> : null}

      <Card style={{ marginTop: 14, gap: 10, padding: 12 }}>
        <Field
          label={t("freelancer.class_title")}
          value={form.title}
          onChangeText={(v) => setForm((f) => ({ ...f, title: v }))}
          placeholder={t("freelancer.class_title_ph")}
        />
        <Field
          label={t("freelancer.level")}
          value={form.level}
          onChangeText={(v) => setForm((f) => ({ ...f, level: v }))}
          placeholder="e.g. Beginner"
        />
        <View style={styles.modeRow}>
          {(["online", "in_person", "hybrid"] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setForm((f) => ({ ...f, mode: m }))}
              style={[styles.modeChip, form.mode === m && styles.modeOn]}
            >
              <Text style={[styles.modeText, form.mode === m && styles.modeTextOn]}>{m}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label={t("freelancer.price")}
          value={form.price_gbp}
          onChangeText={(v) => setForm((f) => ({ ...f, price_gbp: v }))}
          placeholder="25"
          keyboardType="decimal-pad"
        />
        <Field
          label={t("freelancer.schedule")}
          value={form.schedule}
          onChangeText={(v) => setForm((f) => ({ ...f, schedule: v }))}
          placeholder={t("freelancer.schedule_ph")}
        />
        <Button label={t("more.create_class")} onPress={() => void create()} disabled={busy || !form.title.trim()} loading={busy} />
      </Card>

      <View style={{ marginTop: 18 }}>
        <Text style={styles.section}>{t("freelancer.live_classes")}</Text>
        <Card>
          {rows.map((o) => (
            <ListItem
              key={o.id}
              title={o.title}
              subtitle={[o.level, o.mode, o.schedule].filter(Boolean).join(" · ")}
              right={
                <Chip tone={o.status === "Live" ? "good" : "amber"}>
                  {o.price_gbp != null ? `£${o.price_gbp}` : o.status}
                </Chip>
              }
            />
          ))}
          {!rows.length ? <Empty text={t("common.empty")} /> : null}
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  err: { marginTop: 8, color: colors.rose, fontSize: 13 },
  ok: { marginTop: 8, color: colors.good, fontSize: 13, fontWeight: "600" },
  hint: { marginTop: 8, color: colors.muted, fontSize: 12 },
  section: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink, marginBottom: 10 },
  amt: { fontWeight: "700", color: colors.ink },
  modeRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  modeChip: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.bg,
  },
  modeOn: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  modeText: { fontSize: 12, fontWeight: "600", color: colors.muted },
  modeTextOn: { color: colors.brand },
});
