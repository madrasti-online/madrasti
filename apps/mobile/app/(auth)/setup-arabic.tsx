import { Redirect, router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useAuth } from "../../src/auth/AuthContext";
import { Button, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

/** After Independent role: start Arabic wizard; pay later. */
export default function SetupArabicScreen() {
  const { user } = useAuth();
  const { t } = useI18n();

  if (!user) return <Redirect href="/(auth)/login" />;

  return (
    <View style={styles.wrap}>
      <Title>{t("auth.arabic_setup_title")}</Title>
      <Text style={styles.sub}>{t("auth.arabic_setup_body")}</Text>
      <Text style={styles.step}>{t("auth.arabic_setup_step")}</Text>
      <Button
        label={t("auth.start_placement")}
        onPress={() => router.replace("/(app)")}
      />
      <Pressable onPress={() => router.replace("/(app)")} style={styles.secondary}>
        <Text style={styles.secondaryText}>{t("auth.pay_later")}</Text>
      </Pressable>
      <Text style={styles.note}>{t("auth.pay_later_note")}</Text>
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
