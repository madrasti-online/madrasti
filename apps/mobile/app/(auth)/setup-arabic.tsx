import { Redirect, router } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { selfStudyApi } from "../../src/api/selfStudy";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

/** After Independent role: create the self-study learner, then open placement. */
export default function SetupArabicScreen() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  if (!user) return <Redirect href="/(auth)/login" />;

  const start = async () => {
    setErr("");
    setSaving(true);
    try {
      const existing = await selfStudyApi.me().catch(() => null);
      if (!existing?.learner) {
        await selfStudyApi.createLearner({
          display_name: user.full_name,
          learner_kind: user.account_kind === "adult_learner" ? "adult" : "adult",
        }).catch((e) => {
          const msg = e instanceof Error ? e.message : "";
          if (!/already exists/i.test(msg)) throw e;
        });
      }
      router.replace("/(app)");
    } catch (e) {
      setErr(userMessageFromError(e, "Could not start Arabic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BrandCornerBar safeTop />
      <View style={[styles.wrap, { paddingTop: 12 }]}>
      <Title>{t("auth.arabic_setup_title")}</Title>
      <Text style={styles.sub}>{t("auth.arabic_setup_body")}</Text>
      <Text style={styles.step}>{t("auth.arabic_setup_step")}</Text>
      {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
      <Button label={t("auth.start_placement")} onPress={() => void start()} loading={saving} />
      <Pressable onPress={() => void start()} style={styles.secondary}>
        <Text style={styles.secondaryText}>{t("auth.pay_later")}</Text>
      </Pressable>
      <Text style={styles.note}>{t("auth.pay_later_note")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 72, gap: 12 },
  sub: { color: colors.muted, lineHeight: 20 },
  step: { fontWeight: "800", color: lightTokens.brandDeep, marginTop: 8 },
  secondary: { borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", paddingVertical: 14 },
  secondaryText: { color: lightTokens.brandDeep, fontWeight: "800" },
  note: { color: colors.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
});
