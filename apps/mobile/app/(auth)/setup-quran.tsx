import { Redirect, router } from "expo-router";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { quranApi } from "../../src/api/quran";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { Button, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

type Plan = "juz_amma" | "continue" | "new";
type Goal = "memorize" | "revision" | "consolidation";
type Track = "self_study" | "async_muhaffiz" | "live_muhaffiz";

const STEPS = ["Your plan", "Your goal", "Your time", "Track", "Confirm"];

function weekdayList(count: number) {
  return [0, 1, 2, 3, 4, 5, 6].slice(0, Math.max(1, Math.min(7, count)));
}

/** After Quran-only role: save the memorisation plan on the API. */
export default function SetupQuranScreen() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<Plan>("juz_amma");
  const [goal, setGoal] = useState<Goal>("memorize");
  const [track, setTrack] = useState<Track>("self_study");
  const [days, setDays] = useState(5);
  const [mins, setMins] = useState(15);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  if (!user) return <Redirect href="/(auth)/login" />;

  const plans: { id: Plan; label: string }[] = [
    { id: "juz_amma", label: t("auth.quran_juz_amma") },
    { id: "continue", label: t("auth.quran_continue") },
    { id: "new", label: t("auth.quran_new") },
  ];
  const goals: { id: Goal; label: string }[] = [
    { id: "memorize", label: "Memorise" },
    { id: "revision", label: "Revision" },
    { id: "consolidation", label: "Consolidation" },
  ];
  const tracks: { id: Track; label: string }[] = [
    { id: "self_study", label: "Self study" },
    { id: "async_muhaffiz", label: "Async Muhaffiz" },
    { id: "live_muhaffiz", label: "Live Muhaffiz" },
  ];

  const save = async () => {
    setErr("");
    setSaving(true);
    try {
      const goal_kind = plan === "juz_amma" ? "juz_amma" : plan === "new" ? "surah" : "full";
      await quranApi.putProgramme({
        level: "beginner",
        goal_kind,
        goal_chapter: plan === "new" ? 1 : null,
        goal_juz: plan === "juz_amma" ? 30 : null,
        days: weekdayList(days),
        session_minutes: mins,
        goal,
        track,
        start_surah: plan === "new" ? 1 : plan === "juz_amma" ? 78 : null,
        juz: plan === "juz_amma" ? 30 : null,
        days_per_week: days,
        minutes_per_day: mins,
      });
      router.replace("/(app)");
    } catch (e) {
      setErr(userMessageFromError(e, "Could not save the Quran plan"));
    } finally {
      setSaving(false);
    }
  };

  const last = step === STEPS.length - 1;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={styles.wrap}>
      <Text style={styles.stepNote}>{`Screen ${step + 1} of ${STEPS.length}`}</Text>
      <Title>{STEPS[step]}</Title>
      <Text style={styles.sub}>{t("auth.change_later")}</Text>
      <View style={styles.bars}>
        {STEPS.map((name, i) => (
          <View key={name} style={[styles.bar, i <= step && styles.barOn]} />
        ))}
      </View>

      {step === 0
        ? plans.map((item) => {
            const on = plan === item.id;
            return (
              <Pressable key={item.id} onPress={() => setPlan(item.id)} style={[styles.card, on && styles.cardOn]}>
                <Text style={styles.cardText}>{item.label}</Text>
              </Pressable>
            );
          })
        : null}

      {step === 1 ? (
        <View style={styles.row}>
          {goals.map((item) => (
            <Pressable key={item.id} onPress={() => setGoal(item.id)} style={[styles.chip, goal === item.id && styles.chipOn]}>
              <Text style={[styles.chipText, goal === item.id && styles.chipTextOn]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 2 ? (
        <>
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
        </>
      ) : null}

      {step === 3
        ? tracks.map((item) => (
            <Pressable key={item.id} onPress={() => setTrack(item.id)} style={[styles.card, track === item.id && styles.cardOn]}>
              <Text style={styles.cardText}>{item.label}</Text>
            </Pressable>
          ))
        : null}

      {step === 4 ? (
        <View style={styles.card}>
          <Text style={styles.cardText}>{plans.find((p) => p.id === plan)?.label}</Text>
          <Text style={styles.sub}>Goal: {goal}</Text>
          <Text style={styles.sub}>Track: {track}</Text>
          <Text style={styles.sub}>
            {days} days · {mins} min
          </Text>
        </View>
      ) : null}

      {err ? <Text style={{ color: colors.rose }}>{err}</Text> : null}
      <View style={styles.navRow}>
        <View style={{ flex: 1 }}>
          <Button
            label={step === 0 ? "Back" : "Previous"}
            variant="secondary"
            onPress={() => (step === 0 ? router.back() : setStep(step - 1))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={last ? t("auth.continue") : "Next"}
            onPress={() => (last ? void save() : setStep(step + 1))}
            loading={saving}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, padding: 24, paddingTop: 72, paddingBottom: 40, gap: 10 },
  sub: { color: colors.muted, marginBottom: 4 },
  stepNote: { fontWeight: "800", color: lightTokens.brandDeep },
  bars: { flexDirection: "row", gap: 6, marginBottom: 6 },
  bar: { flex: 1, height: 7, borderRadius: 99, backgroundColor: lightTokens.line },
  barOn: { backgroundColor: lightTokens.brand },
  card: { borderRadius: 16, borderWidth: 1.5, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14 },
  cardOn: { borderColor: lightTokens.select, backgroundColor: lightTokens.saffronSoft },
  cardText: { fontWeight: "800", color: lightTokens.ink },
  label: { fontWeight: "800", color: lightTokens.brandDeep, marginTop: 8 },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: lightTokens.panel },
  chipOn: { backgroundColor: lightTokens.brand, borderColor: lightTokens.brand },
  chipText: { fontWeight: "800", color: lightTokens.muted },
  chipTextOn: { color: "#fff" },
  navRow: { flexDirection: "row", gap: 8, marginTop: 8 },
});
