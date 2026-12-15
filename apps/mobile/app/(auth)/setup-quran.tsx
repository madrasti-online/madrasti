import AsyncStorage from "@react-native-async-storage/async-storage";
import { Redirect, router } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useAuth } from "../../src/auth/AuthContext";
import { Button, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

const PROGRAM_KEY = "madrasti_quran_program";

type Plan = "juz_amma" | "continue" | "new";

/** After Quran-only role: set what to learn. */
export default function SetupQuranScreen() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [plan, setPlan] = useState<Plan>("juz_amma");
  const [days, setDays] = useState(5);
  const [mins, setMins] = useState(15);

  if (!user) return <Redirect href="/(auth)/login" />;

  const plans: { id: Plan; label: string }[] = [
    { id: "juz_amma", label: t("auth.quran_juz_amma") },
    { id: "continue", label: t("auth.quran_continue") },
    { id: "new", label: t("auth.quran_new") },
  ];

  const save = async () => {
    await AsyncStorage.setItem(PROGRAM_KEY, JSON.stringify({ plan, days, mins }));
    router.replace("/(app)");
  };

  return (
    <View style={styles.wrap}>
      <Title>{t("auth.quran_setup_title")}</Title>
      <Text style={styles.sub}>{t("auth.change_later")}</Text>
      {plans.map((item) => {
        const on = plan === item.id;
        return (
          <Pressable key={item.id} onPress={() => setPlan(item.id)} style={[styles.card, on && styles.cardOn]}>
            <Text style={styles.cardText}>{item.label}</Text>
          </Pressable>
        );
      })}
      <Text style={styles.label}>{t("auth.days_week")}</Text>
      <View style={styles.row}>
        {[3, 5, 7].map((n) => (
          <Pressable key={n} onPress={() => setDays(n)} style={[styles.chip, days === n && styles.chipOn]}>
            <Text style={[styles.chipText, days === n && styles.chipTextOn]}>{n}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>{t("auth.mins_day")}</Text>
      <View style={styles.row}>
        {[10, 15, 20].map((n) => (
          <Pressable key={n} onPress={() => setMins(n)} style={[styles.chip, mins === n && styles.chipOn]}>
            <Text style={[styles.chipText, mins === n && styles.chipTextOn]}>{n}</Text>
          </Pressable>
        ))}
      </View>
      <Button label={t("auth.continue")} onPress={() => void save()} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 72, gap: 10 },
  sub: { color: colors.muted, marginBottom: 4 },
  card: { borderRadius: 16, borderWidth: 1.5, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14 },
  cardOn: { borderColor: lightTokens.select, backgroundColor: lightTokens.saffronSoft },
  cardText: { fontWeight: "800", color: lightTokens.ink },
  label: { fontWeight: "800", color: lightTokens.brandDeep, marginTop: 8 },
  row: { flexDirection: "row", gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: lightTokens.panel },
  chipOn: { backgroundColor: lightTokens.brand, borderColor: lightTokens.brand },
  chipText: { fontWeight: "800", color: lightTokens.muted },
  chipTextOn: { color: "#fff" },
});
