import { Redirect, router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { quranApi } from "../../src/api/quran";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Title } from "../../src/components/ui";
import { useI18n, useRtlFlip } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

type Plan = "juz_amma" | "continue" | "new";
type Goal = "memorize" | "revision" | "consolidation";
type Track = "self_study" | "async_muhaffiz" | "live_muhaffiz";

const STEP_KEYS = ["auth.quran_step_plan", "auth.quran_step_goal", "auth.quran_step_time", "auth.quran_step_track", "auth.quran_step_confirm"] as const;
const MIN_MINS = 5;
const MAX_MINS = 120;
const MINUTE_CHOICES = [10, 15, 20, 30];

function clampMinutes(value: number) {
  if (!Number.isFinite(value)) return 15;
  return Math.max(MIN_MINS, Math.min(MAX_MINS, Math.round(value)));
}

function weekdayList(count: number) {
  return [0, 1, 2, 3, 4, 5, 6].slice(0, Math.max(1, Math.min(7, count)));
}

/** After Quran-only role: save the memorisation plan on the API. */
export default function SetupQuranScreen() {
  const { user } = useAuth();
  const { t, isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const [step, setStep] = useState(0);
  const [plan, setPlan] = useState<Plan>("juz_amma");
  const [goal, setGoal] = useState<Goal>("memorize");
  const [track, setTrack] = useState<Track>("self_study");
  const [days, setDays] = useState(5);
  const [mins, setMins] = useState(15);
  const [minsText, setMinsText] = useState("15");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void quranApi
      .meProgramme()
      .then((res) => {
        if (!active || !res.programme) return;
        const p = res.programme;
        const kind = String(p.goal_kind || "");
        setPlan(kind === "juz_amma" ? "juz_amma" : kind === "full" ? "continue" : "new");
        const nextGoal = String(p.goal || "memorize");
        if (nextGoal === "memorize" || nextGoal === "revision" || nextGoal === "consolidation") setGoal(nextGoal);
        const nextTrack = String(p.track || "self_study");
        if (nextTrack === "self_study" || nextTrack === "async_muhaffiz" || nextTrack === "live_muhaffiz") setTrack(nextTrack);
        const dayCount = Number(p.days_per_week || (Array.isArray(p.days) ? p.days.length : 5) || 5);
        setDays(dayCount === 3 || dayCount === 7 ? dayCount : 5);
        const minutes = clampMinutes(Number(p.minutes_per_day || p.session_minutes || 15));
        setMins(minutes);
        setMinsText(String(minutes));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  if (!user) return <Redirect href="/(auth)/login" />;

  const steps = STEP_KEYS.map((key) => t(key));
  const plans: { id: Plan; label: string }[] = [
    { id: "juz_amma", label: t("auth.quran_juz_amma") },
    { id: "continue", label: t("auth.quran_continue") },
    { id: "new", label: t("auth.quran_new") },
  ];
  const goals: { id: Goal; label: string }[] = [
    { id: "memorize", label: t("auth.goal_memorize") },
    { id: "revision", label: t("auth.goal_revision") },
    { id: "consolidation", label: t("auth.goal_consolidation") },
  ];
  const tracks: { id: Track; label: string }[] = [
    { id: "self_study", label: t("auth.track_self") },
    { id: "async_muhaffiz", label: t("auth.track_async") },
    { id: "live_muhaffiz", label: t("auth.track_live") },
  ];

  const chooseMinutes = (value: number) => {
    const next = clampMinutes(value);
    setMins(next);
    setMinsText(String(next));
  };

  const save = async () => {
    const typed = Number(minsText);
    if (!Number.isFinite(typed) || typed < MIN_MINS || typed > MAX_MINS) {
      setErr(t("auth.mins_range"));
      setStep(2);
      return;
    }
    const sessionMinutes = clampMinutes(typed);
    setMins(sessionMinutes);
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
        session_minutes: sessionMinutes,
        goal,
        track,
        start_surah: plan === "new" ? 1 : plan === "juz_amma" ? 78 : null,
        juz: plan === "juz_amma" ? 30 : null,
        days_per_week: days,
        minutes_per_day: sessionMinutes,
      });
      router.replace("/(app)");
    } catch (e) {
      setErr(userMessageFromError(e, "Could not save the Quran plan"));
    } finally {
      setSaving(false);
    }
  };

  const last = step === steps.length - 1;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <BrandCornerBar safeTop />
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={[styles.wrap, { paddingTop: 12 }]}>
      <Text style={[styles.stepNote, { textAlign: align }]}>
        {t("auth.screen_of").replace("{n}", String(step + 1)).replace("{total}", String(steps.length))}
      </Text>
      <Title>{steps[step]}</Title>
      <Text style={[styles.sub, { textAlign: align }]}>{t("auth.change_later")}</Text>
      <View style={[styles.bars, rtlFlip && styles.rowRtl]}>
        {steps.map((name, i) => (
          <View key={name} style={[styles.bar, i <= step && styles.barOn]} />
        ))}
      </View>

      {step === 0
        ? plans.map((item) => {
            const on = plan === item.id;
            return (
              <Pressable key={item.id} onPress={() => setPlan(item.id)} style={[styles.card, on && styles.cardOn]}>
                <Text style={[styles.cardText, { textAlign: align }]}>{item.label}</Text>
              </Pressable>
            );
          })
        : null}

      {step === 1 ? (
        <View style={[styles.row, rtlFlip && styles.rowRtl]}>
          {goals.map((item) => (
            <Pressable key={item.id} onPress={() => setGoal(item.id)} style={[styles.chip, goal === item.id && styles.chipOn]}>
              <Text style={[styles.chipText, goal === item.id && styles.chipTextOn]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {step === 2 ? (
        <>
          <Text style={[styles.label, { textAlign: align }]}>{t("auth.days_week")}</Text>
          <View style={[styles.row, rtlFlip && styles.rowRtl]}>
            {[3, 5, 7].map((n) => (
              <Pressable key={n} onPress={() => setDays(n)} style={[styles.chip, days === n && styles.chipOn]}>
                <Text style={[styles.chipText, days === n && styles.chipTextOn]}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.label, { textAlign: align }]}>{t("auth.mins_day")}</Text>
          <View style={[styles.row, rtlFlip && styles.rowRtl]}>
            {MINUTE_CHOICES.map((n) => (
              <Pressable key={n} onPress={() => chooseMinutes(n)} style={[styles.chip, mins === n && styles.chipOn]}>
                <Text style={[styles.chipText, mins === n && styles.chipTextOn]}>{n}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.label, { textAlign: align }]}>{t("auth.mins_custom")}</Text>
          <TextInput
            value={minsText}
            onChangeText={(value) => {
              const digits = value.replace(/[^\d]/g, "").slice(0, 3);
              setMinsText(digits);
              const next = Number(digits);
              if (digits && Number.isFinite(next)) setMins(next);
            }}
            keyboardType="number-pad"
            placeholder="15"
            placeholderTextColor={colors.muted}
            style={[styles.input, { textAlign: align }]}
            accessibilityLabel={t("auth.mins_custom")}
          />
        </>
      ) : null}

      {step === 3
        ? tracks.map((item) => (
            <Pressable key={item.id} onPress={() => setTrack(item.id)} style={[styles.card, track === item.id && styles.cardOn]}>
              <Text style={[styles.cardText, { textAlign: align }]}>{item.label}</Text>
            </Pressable>
          ))
        : null}

      {step === 4 ? (
        <View style={styles.card}>
          <Text style={[styles.cardText, { textAlign: align }]}>{plans.find((p) => p.id === plan)?.label}</Text>
          <Text style={[styles.sub, { textAlign: align }]}>{t("auth.goal_label")}: {goals.find((g) => g.id === goal)?.label}</Text>
          <Text style={[styles.sub, { textAlign: align }]}>{t("auth.track_label")}: {tracks.find((item) => item.id === track)?.label}</Text>
          <Text style={[styles.sub, { textAlign: align }]}>
            {t("auth.days_min").replace("{days}", String(days)).replace("{mins}", String(clampMinutes(Number(minsText) || mins)))}
          </Text>
        </View>
      ) : null}

      {err ? <Text style={{ color: colors.rose, textAlign: align }}>{err}</Text> : null}
      <View style={[styles.navRow, rtlFlip && styles.rowRtl]}>
        <View style={{ flex: 1 }}>
          <Button
            label={step === 0 ? t("onboarding.back") : t("auth.previous")}
            variant="secondary"
            onPress={() => (step === 0 ? router.back() : setStep(step - 1))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={last ? t("auth.continue") : t("auth.next")}
            onPress={() => {
              if (last) {
                void save();
                return;
              }
              if (step === 2) {
                const typed = Number(minsText);
                if (!Number.isFinite(typed) || typed < MIN_MINS || typed > MAX_MINS) {
                  setErr(t("auth.mins_range"));
                  return;
                }
                chooseMinutes(typed);
                setErr("");
              }
              setStep(step + 1);
            }}
            loading={saving}
          />
        </View>
      </View>
    </ScrollView>
    </View>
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
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: "700",
    color: lightTokens.ink,
  },
  navRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  rowRtl: { flexDirection: "row-reverse" },
});
