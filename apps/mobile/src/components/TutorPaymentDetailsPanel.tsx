import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { opsApi, type SavedTutorPaymentDetails, type TutorPaymentDetails } from "../api/ops";
import { useI18n } from "../i18n";
import { paymentBankFields, paymentChanges, type PaymentDraft } from "../lib/tutorPayments";
import { useTheme } from "../theme/ThemeContext";
import { Button, Card, Field, SectionHead, Title } from "./ui";

export function TutorPaymentDetailsPanel({ onBack }: { onBack: () => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [saved, setSaved] = useState<SavedTutorPaymentDetails | null>(null);
  const [draft, setDraft] = useState<PaymentDraft>({});
  const [attempt, retry] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const alive = useRef(false), submitting = useRef(false);

  useEffect(() => {
    let active = true;
    alive.current = true;
    setError("");
    void opsApi.tutorPaymentDetails().then(data => {
      if (active) setSaved(data);
    }).catch(() => { if (active) setError(t("payout.load_failed")); });
    return () => { active = false; alive.current = false; };
  }, [attempt, t]);

  const changes = saved ? paymentChanges(saved, draft) : {};
  const confirmBank = saved?.bank_from_registration && !Object.keys(changes).length;
  const invalidEmail = !!changes.paypal_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.paypal_email);
  const save = async () => {
    if (!saved || submitting.current || (!Object.keys(changes).length && !confirmBank) || invalidEmail) return;
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      await opsApi.patchTutorPaymentDetails(confirmBank ? { confirm_registration_bank: true } : changes);
      if (alive.current) onBack();
    } catch {
      if (alive.current) setError(t("payout.save_failed"));
    } finally {
      submitting.current = false;
      if (alive.current) setSaving(false);
    }
  };
  const field = (key: keyof TutorPaymentDetails, label: string, maxLength: number) => (
    <Field key={key} label={label} accessibilityLabel={label} value={draft[key] ?? saved?.[key] ?? ""}
      onChangeText={value => setDraft(prev => ({ ...prev, [key]: value }))}
      editable={!saving} maxLength={maxLength} autoCapitalize={key === "iban" ? "characters" : "none"}
      keyboardType={key === "paypal_email" ? "email-address" : "default"} autoCorrect={false} />
  );
  return (
    <View style={{ gap: 12 }}>
      <Title>{t("payout.payment_details")}</Title>
      <Button label={t("payout.back_to_cashout")} variant="secondary" disabled={saving} onPress={onBack} />
      {error ? <Text accessibilityRole="alert" style={{ color: colors.rose }}>{error}</Text> : null}
      {!saved ? (error
        ? <Button variant="soft" label={t("common.retry")} onPress={() => retry(n => n + 1)} />
        : <Text style={{ color: colors.muted }}>{t("common.loading")}</Text>) : <>
        <Card style={{ gap: 8 }}>
          <SectionHead title={t("profile.bank")} />
          {paymentBankFields.map((key) => field(key, t(`profile.${key}`),
            key === "account_name" || key === "bank_name" ? 200 : key === "account_number" ? 128 : 64))}
        </Card>
        <Card style={{ gap: 8 }}>
          <SectionHead title={t("payout.paypal_details")} />
          {field("paypal_email", t("payout.paypal_email"), 254)}
          {invalidEmail ? <Text style={{ color: colors.rose }}>{t("payout.invalid_email")}</Text> : null}
        </Card>
        <Button label={confirmBank ? t("payout.save_bank") : t("common.save")}
          disabled={saving || (!Object.keys(changes).length && !confirmBank) || invalidEmail}
          loading={saving} onPress={() => void save()} />
      </>}
    </View>
  );
}
