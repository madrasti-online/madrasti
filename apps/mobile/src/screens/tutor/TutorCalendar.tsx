/**
 * Private tutor · Calendar — exact port of the zip's `tutorCalendar()` → `classCalendar()` for the
 * tutor role: week strip, then the chosen day's sessions (online = `tutorSessionCard`, in person =
 * `.calendar-session` row). `onSelectDay` = `calendarDay(i)` / `tutorDay(i)`.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeContext";
import { DAYS, canJoinSession, subjectOf, type TutorSession } from "./model";
import { ListIcon, MenuHeading, Muted, SectionHeadRow, StatusChip, SubjectTag, ZBtn, subjectColors } from "./parts";
import { TutorSessionCard, type sessionCardLabels } from "./TutorSessionCard";

const defaultLabels = {
  title: "Calendar",
  back: "Back",
  sessions: "sessions",
  noClasses: "No classes today.",
  min: "min",
  scheduled: "Scheduled",
  live: "Live now",
  ended: "Ended",
  join: "Join",
};

export type TutorCalendarProps = {
  /** All sessions of the week (zip `sessionList()`), each with its weekday in `day`. */
  sessions: (TutorSession & { teacher?: string })[];
  /** 0 = Sun … 6 = Sat */
  day: number;
  onSelectDay: (day: number) => void;
  onBack: () => void;
  onJoin: (sessionId: string) => void;
  onCancelSession: (sessionId: string) => void;
  days?: string[];
  labels?: Partial<typeof defaultLabels>;
  sessionLabels?: Partial<typeof sessionCardLabels>;
};

export function TutorCalendar(p: TutorCalendarProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const days = p.days ?? DAYS;
  const list = p.sessions.filter((c) => c.day === p.day).sort((a, b) => a.time.localeCompare(b.time));
  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} backLabel={L.back} />

      {/* `.calendar-week` — 7 equal columns, gap 4; `.btn` 54px, padding 4/0, 11px; small margin-top 4 */}
      <View style={{ flexDirection: "row", gap: 4 }}>
        {days.map((d, i) => {
          const on = p.day === i;
          const count = p.sessions.filter((c) => c.day === i).length;
          const fg = on ? colors.onSelect : colors.ink;
          return (
            <Pressable
              key={i}
              onPress={() => p.onSelectDay(i)}
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  minWidth: 0,
                  height: 54,
                  paddingVertical: 4,
                  borderWidth: 1,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: on ? colors.select : colors.panel,
                  borderColor: on ? colors.select : colors.line,
                },
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "700", color: fg }}>
                {d}
              </Text>
              <Text style={{ fontSize: 9.17, fontWeight: "700", color: fg, marginTop: 4 }}>{count || "·"}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ marginTop: 22 }}>
        <SectionHeadRow title={days[p.day] ?? ""} right={<StatusChip>{`${list.length} ${L.sessions}`}</StatusChip>} />
        {list.length ? (
          list.map((c) => {
            if (c.mode === "Online") {
              return <TutorSessionCard key={c.id} session={c} onJoin={p.onJoin} onCancel={p.onCancelSession} labels={p.sessionLabels} />;
            }
            const subj = subjectColors(colors, subjectOf(c.name));
            return (
              <View
                key={c.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingVertical: 16,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.line,
                  borderStartWidth: 4,
                  borderStartColor: subj.fg,
                  paddingStart: 12,
                }}
              >
                <ListIcon icon="book" bg={subj.bg} fg={subj.fg} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <SubjectTag name={c.name} />
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{c.name}</Text>
                  <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2, lineHeight: 15.4 }}>{`${c.time} · ${c.mins} ${L.min} · ${c.mode}`}</Text>
                  {c.teacher ? <Text style={{ fontSize: 11, color: colors.muted, marginTop: 2, lineHeight: 15.4 }}>{c.teacher}</Text> : null}
                  <StatusChip tone={c.status === "live" ? "good" : "blue"} style={{ alignSelf: "flex-start", marginTop: 6 }}>
                    {c.status === "live" ? L.live : c.status === "ended" ? L.ended : L.scheduled}
                  </StatusChip>
                </View>
                {canJoinSession(c) ? <ZBtn variant="primary" icon="camera" label={L.join} onPress={() => p.onJoin(c.id)} /> : null}
              </View>
            );
          })
        ) : (
          <Muted>{L.noClasses}</Muted>
        )}
      </View>
    </View>
  );
}
