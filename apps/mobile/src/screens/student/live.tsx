/**
 * Live-class chrome from the zip: `sessionList` item shape, `canJoinSession`, `sessionTiming`,
 * `timerText`, `liveTiming()` and the 1s `updateLiveTimers()` tick. The classroom room itself
 * (LiveKit) is not part of this file — joining is a prop callback.
 */
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useI18n } from "../../i18n";
import { useStudentColors } from "./StudentStyleContext";

export type LiveSession = {
  id: string;
  name: string;
  teacher: string;
  /** 0 = Sunday … 6 = Saturday. */
  day: number;
  time: string;
  mins?: number;
  mode?: "Online" | "In person";
  status: "scheduled" | "live" | "ended" | "cancelled";
  /** Epoch ms the live session started (drives Elapsed / Remaining). */
  startedAt?: number;
  joinable?: boolean;
  /** Shown when Join is not available. */
  joinReason?: string;
};

/** `timerText(seconds)` → `HH:MM:SS`. */
export function timerText(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** `canJoinSession(id)` — live and online. */
export function canJoinSession(s: LiveSession | undefined | null): boolean {
  return Boolean(s && s.mode === "Online" && (s.joinable ?? s.status === "live"));
}

/** `sessionTiming(id, now)` — elapsed / remaining seconds of a live online session. */
export function sessionTiming(s: LiveSession, now = Date.now()): { elapsed: number; remaining?: number } | null {
  if (!canJoinSession(s) || s.startedAt == null) return null;
  const elapsed = Math.max(0, Math.floor((now - (s.startedAt ?? now)) / 1000));
  return { elapsed, remaining: s.mins == null ? undefined : Math.max(0, s.mins * 60 - elapsed) };
}

/** `studentNextSession()` — the first joinable session, else the first one. */
export function nextSession(sessions: LiveSession[]): LiveSession | undefined {
  return sessions.find((s) => canJoinSession(s)) || sessions[0];
}

/** `updateLiveTimers()` — re-render once a second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** `liveTiming(c)` — `.live-timing`: "Elapsed HH:MM:SS   Remaining HH:MM:SS" (12px, gap 8/20, mt 12). */
export function LiveTiming({
  session,
  color,
  labels,
  style,
}: {
  session: LiveSession;
  /** Text colour (hero = `--m-on-brand`, elsewhere ink). */
  color?: string;
  labels?: { elapsed?: string; remaining?: string };
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  const live = canJoinSession(session);
  const now = useNow(live);
  const timing = sessionTiming(session, now);
  if (!timing) return null;
  const fg = color ?? c.ink;
  return (
    <View style={[styles.wrap, isRtl && { flexDirection: "row-reverse" }, style]}>
      {[
        [labels?.elapsed ?? "Elapsed", timing.elapsed],
        [labels?.remaining ?? "Remaining", timing.remaining],
      ].filter(([,secs]) => secs != null).map(([label, secs]) => (
        <View key={String(label)} style={[styles.item, isRtl && { flexDirection: "row-reverse" }]}>
          <Text style={[styles.text, { color: fg }]}>{label}</Text>
          <Text style={[styles.text, styles.strong, { color: fg }]}>{timerText(Number(secs))}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", rowGap: 8, columnGap: 20, marginTop: 12 },
  item: { flexDirection: "row", alignItems: "baseline" },
  text: { fontSize: 12 },
  /** `strong{min-width:8ch;margin-inline-start:4px;font-variant-numeric:tabular-nums;direction:ltr}` */
  strong: { fontWeight: "700", fontVariant: ["tabular-nums"], minWidth: 68, marginStart: 4, writingDirection: "ltr" },
});
