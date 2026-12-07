/**
 * Teacher · Calendar — exact port of the zip's `classCalendar()` for the teacher role
 * (pages/classCalendar.js, calendarDay.js, sessionList.js) plus the live-session pieces
 * `liveTiming()` / `countdownContent()` (timers tick like updateLiveTimers()).
 * Only the cards and buttons are ported; the classroom itself is not.
 */
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { Section } from "../../components/parts";
import { Chip } from "../../components/ui";
import type { DesignTokens } from "../../theme/designTokens";
import { useTheme } from "../../theme/ThemeContext";
import { MenuHeading } from "./TeacherMore";
import { Btn, SectionHeadRow } from "./parts";
import { DAYS, SUBJECT_LABEL, subjectOf, timerText, type CourseSession, type Subject } from "./types";

/** `[data-subject]` → `--subj` / `--subj-soft`. */
export function subjectColors(colors: DesignTokens, s: Subject) {
  switch (s) {
    case "quran":
      return { fg: colors.good, bg: colors.goodSoft };
    case "arabic":
      return { fg: colors.sky, bg: colors.skySoft };
    case "tajweed":
      return { fg: colors.plum, bg: colors.plumSoft };
    case "school":
      return { fg: colors.saffronInk, bg: colors.saffronSoft };
    default:
      return { fg: colors.brand, bg: colors.brandSoft };
  }
}

/** `subjectTag(name)` — `.subject-tag`: 10px/700, pill, padding 4/8, margin-bottom 6. */
export function SubjectTag({ name, labels }: { name: string; labels?: Partial<Record<Subject, string>> }) {
  const { colors } = useTheme();
  const k = subjectOf(name);
  const c = subjectColors(colors, k);
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: c.bg, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 8, marginBottom: 6 }}>
      <Text style={{ fontSize: 10, fontWeight: "700", color: c.fg }}>{labels?.[k] ?? SUBJECT_LABEL[k]}</Text>
    </View>
  );
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** `liveTiming(c)` — `.live-timing`: wrap, gap 8/20, margin-top 12, 12px; strong tabular, LTR. */
export function LiveTiming({
  session,
  labels,
}: {
  session: Pick<CourseSession, "status" | "mode" | "mins" | "startedAt">;
  labels?: { elapsed?: string; remaining?: string };
}) {
  const { colors } = useTheme();
  const live = session.status === "live" && session.mode === "Online" && session.startedAt != null;
  const now = useNow(live);
  if (!live) return null;
  const elapsed = Math.max(0, Math.floor((now - (session.startedAt as number)) / 1000));
  const remaining = Math.max(0, session.mins * 60 - elapsed);
  const item = (label: string, seconds: number) => (
    <View style={{ flexDirection: "row", alignItems: "baseline" }}>
      <Text style={{ fontSize: 12, color: colors.ink }}>{label}</Text>
      <Text style={[styles.tabular, { fontSize: 12, fontWeight: "700", color: colors.ink, writingDirection: "ltr", minWidth: 58, marginStart: 4 }]}>
        {timerText(seconds)}
      </Text>
    </View>
  );
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8, columnGap: 20, alignItems: "center", marginTop: 12 }}>
      {item(labels?.elapsed ?? "Elapsed", elapsed)}
      {item(labels?.remaining ?? "Remaining", remaining)}
    </View>
  );
}

/** `countdownContent(c)` — "Starts in hh:mm:ss" within 15 minutes of a scheduled online session. */
export function SessionCountdown({ startedAt, label = "Starts in" }: { startedAt: number; label?: string }) {
  const { colors } = useTheme();
  const now = useNow(true);
  const seconds = Math.ceil((startedAt - now) / 1000);
  if (!(seconds > 0 && seconds <= 15 * 60)) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 12 }}>
      <Text style={{ fontSize: 12, color: colors.ink }}>{label}</Text>
      <Text style={[styles.tabular, { fontSize: 12, fontWeight: "700", color: colors.ink, writingDirection: "ltr" }]}>{timerText(seconds)}</Text>
    </View>
  );
}

/** One `.calendar-session` row (subject border, icon, tag, name, meta, status chip, Join). */
export function CalendarSession({
  session: c,
  canJoin,
  onJoin,
  showTiming,
  labels,
}: {
  session: CourseSession;
  canJoin: boolean;
  onJoin: () => void;
  /** the zip shows liveTiming() here for students only */
  showTiming?: boolean;
  labels?: Partial<typeof sessionLabels>;
}) {
  const L = { ...sessionLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const subj = subjectColors(colors, subjectOf(c.name));
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 16,
        paddingStart: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
        borderStartWidth: 4,
        borderStartColor: subj.fg,
      }}
    >
      <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: subj.bg, alignItems: "center", justifyContent: "center" }}>
        <Icon name="book" size={18} color={subj.fg} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SubjectTag name={c.name} />
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{c.name}</Text>
        <Text style={{ fontSize: 11, marginTop: 2, lineHeight: 15.4, color: colors.muted }}>{`${c.time} · ${c.mins} ${L.min} · ${c.mode === "Online" ? L.online : L.inPerson}`}</Text>
        <Text style={{ fontSize: 11, marginTop: 2, lineHeight: 15.4, color: colors.muted }}>{c.teacher}</Text>
        <View style={{ alignSelf: "flex-start", marginTop: 6 }}>
          <Chip tone={c.status === "live" ? "good" : "blue"}>{c.status === "live" ? L.liveNow : c.status === "ended" ? L.ended : L.scheduled}</Chip>
        </View>
        {showTiming ? <LiveTiming session={c} /> : null}
      </View>
      {canJoin ? <Btn variant="primary" icon="camera" label={L.join} onPress={onJoin} /> : null}
    </View>
  );
}

const sessionLabels = {
  min: "min",
  online: "Online",
  inPerson: "In person",
  liveNow: "Live now",
  ended: "Ended",
  scheduled: "Scheduled",
  join: "Join",
};

/** `canJoinSession(id)` */
export const canJoinSession = (c: CourseSession) => c.status === "live" && c.mode === "Online";

export type TeacherCalendarProps = {
  sessions: CourseSession[];
  day: number;
  onDay: (day: number) => void;
  onBack: () => void;
  onJoin: (sessionId: string) => void;
  labels?: Partial<typeof defaultLabels>;
  days?: string[];
};

const defaultLabels = {
  title: "Calendar",
  sessions: "sessions",
  noClasses: "No classes today.",
};

export function TeacherCalendar(p: TeacherCalendarProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const days = p.days ?? DAYS;
  const list = p.sessions.filter((c) => c.day === p.day).sort((a, b) => a.time.localeCompare(b.time));
  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} />
      <View style={{ flexDirection: "row", gap: 4 }}>
        {days.map((d, i) => {
          const on = p.day === i;
          const n = p.sessions.filter((c) => c.day === i).length;
          return (
            <Pressable
              key={d}
              onPress={() => p.onDay(i)}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  minWidth: 0,
                  height: 54,
                  paddingVertical: 4,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: on ? colors.select : colors.line,
                  backgroundColor: on ? colors.select : colors.panel,
                  alignItems: "center",
                  justifyContent: "center",
                },
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: "700", color: on ? colors.onSelect : colors.ink }}>{d}</Text>
              <Text style={{ fontSize: 9.17, fontWeight: "700", marginTop: 4, color: on ? colors.onSelect : colors.ink }}>{n || "·"}</Text>
            </Pressable>
          );
        })}
      </View>
      <Section>
        <SectionHeadRow title={days[p.day] ?? ""} right={<Chip tone="good">{`${list.length} ${L.sessions}`}</Chip>} />
        {list.length ? (
          list.map((c) => <CalendarSession key={c.id} session={c} canJoin={canJoinSession(c)} onJoin={() => p.onJoin(c.id)} />)
        ) : (
          <Text style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>{L.noClasses}</Text>
        )}
      </Section>
    </View>
  );
}

/* react-native-web only converts the fontVariant array for registered styles, not inline ones */
const styles = StyleSheet.create({
  tabular: { fontVariant: ["tabular-nums"] },
});
