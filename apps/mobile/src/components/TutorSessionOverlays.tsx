import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo, Keyboard, KeyboardAvoidingView, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Text, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { classroomApi } from "../api/classroom";
import { fetchTutorSessionHistory, type TutorOccurrence, type TutorSessionHistory } from "../api/tutorSessionHistory";
import { useI18n } from "../i18n";
import { attendanceBasisKey, attendanceLabelKey, tutorLocale } from "../screens/tutor/sessionLocale";
import { instant } from "../screens/tutor/sessionPolicy";
import { useTheme } from "../theme/ThemeContext";
import { Field } from "./ui";

export function TutorAction({ label, onPress, kind = "neutral", disabled = false, hint }: {
  label: string; onPress: () => void; kind?: "neutral" | "join" | "danger"; disabled?: boolean; hint?: string;
}) {
  const { colors, resolved } = useTheme();
  const fill = kind === "join" ? "#101010" : kind === "danger" ? "#a62535" : colors.bgDeep;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} accessibilityHint={hint}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: fill, borderColor: kind === "join" && resolved === "dark" ? colors.muted : fill,
        opacity: disabled ? 0.48 : pressed ? 0.8 : 1,
      }]}>
      <Text style={{ color: kind === "neutral" ? colors.ink : "#fff", fontSize: 15, fontWeight: "700", textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
}

/** Reuse one native modal for reason → confirmation; presenting a second modal over a
 * dismissing sheet loses taps on iOS. Android Back and the backdrop follow the visible step. */
function Surface({ title, subtitle, popup = false, onClose, children }: React.PropsWithChildren<{
  title: string; subtitle: string; popup?: boolean; onClose: () => void;
}>) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const heading = useRef<React.ComponentRef<typeof Text>>(null);
  const focusHeading = () => {
    if (heading.current) AccessibilityInfo.sendAccessibilityEvent?.(heading.current, "focus");
  };
  useEffect(() => {
    const frame = requestAnimationFrame(focusHeading);
    return () => cancelAnimationFrame(frame);
  }, [popup]);
  return (
    <Modal transparent animationType="slide" statusBarTranslucent onShow={focusHeading} onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.shade, popup ? styles.center : styles.dock]}
        behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal onAccessibilityEscape={onClose}
          style={[styles.surface, popup ? styles.popup : styles.sheet, {
            backgroundColor: colors.panel, direction: isRtl ? "rtl" : "ltr",
          }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
            padding: 22, paddingBottom: popup ? 22 : Math.max(insets.bottom + 12, 24), gap: 12,
          }}>
            {!popup && <View style={[styles.handle, { backgroundColor: colors.line }]} />}
            <Text accessible ref={heading} accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{title}</Text>
            <Text style={{ color: colors.muted, fontSize: 15 }}>{subtitle}</Text>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function useSessionSubtitle(session: TutorOccurrence, zone?: string) {
  const { locale } = useI18n();
  const L = tutorLocale(locale, zone);
  const start = instant(session.scheduled_start || session.started_at || session.ended_at);
  return Number.isFinite(start) ? `${session.title} · ${L.fullDate.format(start)} · ${L.time.format(start)}` : session.title;
}

export function CancelOccurrence({ session, zone, eligible, onClose, onCancelled }: {
  session: TutorOccurrence; zone?: string; eligible: (at: number) => boolean; onClose: () => void; onCancelled: (id: number) => void;
}) {
  const { locale, isRtl } = useI18n();
  const L = tutorLocale(locale);
  const subtitle = useSessionSubtitle(session, zone);
  const { colors } = useTheme();
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const text = reason.trim();
  function dismiss() {
    if (inFlight.current) return;
    if (confirm) { setConfirm(false); setError(""); }
    else onClose();
  }
  function submit() {
    if (!text || text.length > 500) { setError(L.invalidReason); return; }
    if (!eligible(Date.now())) { setError(L.ineligible); return; }
    Keyboard.dismiss();
    setError("");
    setConfirm(true);
  }
  async function send() {
    if (!confirm || inFlight.current) return;
    if (!eligible(Date.now())) { setError(L.ineligible); return; }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await classroomApi.cancelSession(session.id, text);
      if (result?.id !== session.id || result.status !== "cancelled") throw new Error();
      onCancelled(result.id);
    } catch {
      inFlight.current = false;
      setBusy(false);
      setError(L.cancelFailed);
    }
  }
  return (
    <Surface title={confirm ? L.confirmTitle : L.cancel} subtitle={subtitle} popup={confirm} onClose={dismiss}>
      {confirm ? <>
        <Text style={{ fontSize: 16, color: colors.ink }}>{L.confirmMessage}</Text>
        <Text style={{ color: colors.muted }}>{L.reason}: {text}</Text>
      </> : (
        <Field label={L.reason} accessibilityLabel={L.reason} placeholder={L.reasonHint} multiline
          maxLength={500} value={reason} onChangeText={value => { setReason(value); setError(""); }}
          style={{ minHeight: 88, textAlignVertical: "top", textAlign: isRtl ? "right" : "left" }} />
      )}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.rose }}>{error}</Text>}
      <View style={styles.actions}>
        <TutorAction label={confirm ? L.back : L.dismiss} disabled={busy} onPress={dismiss} />
        <TutorAction label={busy ? L.cancelling : confirm ? L.confirm : L.submit}
          kind="danger" disabled={busy} onPress={confirm ? () => void send() : submit} />
      </View>
    </Surface>
  );
}

export function OccurrenceHistory({ session, zone, refreshKey, onClose }: {
  session: TutorOccurrence; zone?: string; refreshKey: number; onClose: () => void;
}) {
  const { locale } = useI18n();
  const L = tutorLocale(locale);
  const { colors } = useTheme();
  const subtitle = useSessionSubtitle(session, zone);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: TutorSessionHistory | null } | null>(null);
  const key = `${session.id}:${refreshKey}:${attempt}`;
  const data = result?.key === key ? result.data : undefined;
  useEffect(() => {
    let active = true;
    void fetchTutorSessionHistory(session.id).then(history => { if (active) setResult({ key, data: history }); })
      .catch(() => { if (active) setResult({ key, data: null }); });
    return () => { active = false; };
  }, [session.id, key]);
  return (
    <Surface title={L.history} subtitle={subtitle} onClose={onClose}>
      <Text style={{ color: colors.ink }}>{session.duration_minutes == null ? L.durationUnknown :
        `${session.duration_source === "actual" ? L.duration : session.duration_source === "scheduled" ? L.plannedDuration : L.estimatedDuration}: ${L.number.format(session.duration_minutes)} ${L.minutes}`}</Text>
      {session.status === "cancelled" && !!session.cancellation_reason && <Text style={{ color: colors.ink }}>
        {L.reason}: {session.cancellation_reason}
      </Text>}
      {data === null ? <>
        <Text accessibilityRole="alert" style={{ color: colors.rose }}>{L.historyFailed}</Text>
        <TutorAction label={L.retry} onPress={() => setAttempt(n => n + 1)} />
      </> : !data ? <Text style={{ color: colors.muted }}>{L.historyLoading}</Text>
        : data.status === "cancelled" ? <Text style={{ color: colors.ink }}>{L.historyCancelled}</Text>
        : <>
          {data.attendees.length > 0 && <Text style={{ color: colors.muted }}>
            {L[attendanceBasisKey(data.attendance_basis)]}
          </Text>}
          {!data.attendees.length || !data.attendance_known ? <Text style={{ color: colors.muted }}>
            {data.attendance_known ? L.noAttendees : data.attendees.some(a => a.status !== "unknown") ? L.partialAttendance : L.noAttendance}
          </Text> : null}
          {data.attendees.map((person, i) => {
            const label = attendanceLabelKey(data.attendance_basis, person.status);
            return <View key={i} style={[styles.attendee, { borderColor: colors.line }]}>
            <Text style={{ flex: 1, color: colors.ink, fontSize: 16 }}>{person.name}</Text>
            <Text style={{ flexShrink: 1, color: label === "present" ? colors.good : label === "absent" ? colors.rose : colors.muted,
              fontSize: 15, fontWeight: "700" }}>{L[label]}</Text>
          </View>; })}
        </>}
      <TutorAction label={L.close} onPress={onClose} />
    </Surface>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1,
    alignItems: "center", justifyContent: "center", flexShrink: 1 },
  shade: { flex: 1, backgroundColor: "rgba(0,0,0,0.52)" },
  center: { justifyContent: "center", alignItems: "center", padding: 24 },
  dock: { justifyContent: "flex-end", alignItems: "center" },
  surface: { maxHeight: "88%", width: "100%", overflow: "hidden" },
  sheet: { borderTopStartRadius: 28, borderTopEndRadius: 28, maxWidth: 640 },
  popup: { borderRadius: 24, maxWidth: 440 },
  handle: { width: 40, height: 5, borderRadius: 4, alignSelf: "center" },
  title: { fontWeight: "700", fontSize: 22 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 10 },
  attendee: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1 },
});
