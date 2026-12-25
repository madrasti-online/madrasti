/**
 * Private tutor · online session card — exact port of the zip's `tutorSessionCard(c)`
 * (+ `liveTiming`, `countdownContent`, `canJoinSession`, `canCancelTutorSession`).
 * Only the card chrome: Join hands off to the live classroom through `onJoin`.
 */
import React from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeContext";
import { canCancelTutorSession, canJoinSession, sessionCountdown, sessionTiming, subjectOf, timerText, type TutorSession } from "./model";
import { H2, Muted, SessionActions, StatusChip, SubjectTag, ZBtn, ltr, subjectColors, useNow } from "./parts";

export const sessionCardLabels = {
  scheduled: "Scheduled",
  live: "Live now",
  ended: "Ended",
  cancelled: "Cancelled",
  min: "min",
  online: "Online",
  students: "students",
  elapsed: "Elapsed",
  remaining: "Remaining",
  startsIn: "Starts in",
  cancellationMessage: "Cancellation message",
  cancelNote: "Demo only · not sent to students",
  join: "Join",
  cancelClass: "Cancel class",
};

export type TutorSessionCardProps = {
  session: TutorSession;
  onJoin: (id: string) => void;
  onCancel: (id: string) => void;
  hideCancel?: boolean;
  labels?: Partial<typeof sessionCardLabels>;
};

/** `.live-timing` — wrap, gap 8/20, margin-top 12, 12px. */
function Timing({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8, columnGap: 20, alignItems: "center", marginTop: 12 }}>{children}</View>;
}

/** `.live-timing strong` — 700, min-width 8ch (= 68px at 12px), margin-start 4, tabular, LTR. */
function Strong({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink, marginStart: 4, minWidth: 68, fontVariant: ["tabular-nums"] }}>{ltr(children)}</Text>
  );
}

function TimingText({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 12, color: colors.ink }}>{children}</Text>;
}

export function TutorSessionCard({ session: c, onJoin, onCancel, hideCancel = false, labels }: TutorSessionCardProps) {
  const L = { ...sessionCardLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const cancelled = c.status === "cancelled";
  const ticking = c.status === "live" || c.status === "scheduled";
  const now = useNow(ticking);
  const timing = sessionTiming(c, now);
  const countdown = sessionCountdown(c, now);
  const subj = subjectColors(colors, subjectOf(c.name));
  const canJoin = canJoinSession(c);
  const canCancel = !hideCancel && canCancelTutorSession(c);
  return (
    <View
      style={{
        paddingVertical: 18,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
        borderStartWidth: 4,
        borderStartColor: subj.fg,
        paddingStart: 12,
      }}
    >
      <SubjectTag name={c.name} />
      <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexShrink: 1 }}>
          <H2 size={17}>{c.name}</H2>
        </View>
        <StatusChip tone={cancelled ? "rose" : c.status === "live" ? "good" : "blue"}>
          {cancelled ? L.cancelled : c.status === "live" ? L.live : c.status === "ended" ? L.ended : L.scheduled}
        </StatusChip>
      </View>
      <Muted>{`${c.time} · ${c.mins} ${L.min} · ${L.online} · ${c.booked} ${L.students}`}</Muted>
      {timing ? (
        <Timing>
          {/* `<span>Elapsed <strong>…</strong></span>` — label, a space, then the timer */}
          <View style={{ flexDirection: "row", alignItems: "baseline" }}>
            <TimingText>{`${L.elapsed} `}</TimingText>
            <Strong>{timerText(timing.elapsed)}</Strong>
          </View>
          <View style={{ flexDirection: "row", alignItems: "baseline" }}>
            <TimingText>{`${L.remaining} `}</TimingText>
            <Strong>{timerText(timing.remaining)}</Strong>
          </View>
        </Timing>
      ) : null}
      {countdown !== null ? (
        <Timing>
          {/* `<span>Starts in</span><strong>…</strong>` — two flex items, 20px apart */}
          <TimingText>{L.startsIn}</TimingText>
          <Strong>{timerText(countdown)}</Strong>
        </Timing>
      ) : null}
      {cancelled ? (
        <View style={{ borderStartWidth: 3, borderStartColor: colors.rose, paddingStart: 12, marginTop: 12 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{L.cancellationMessage}</Text>
          <Text style={{ fontSize: 13, color: colors.ink, marginVertical: 6 }}>{c.cancelMessage}</Text>
          <Text style={{ fontSize: 10.83, color: colors.muted }}>{L.cancelNote}</Text>
        </View>
      ) : canJoin || canCancel ? (
        <SessionActions>
          {canJoin ? <ZBtn variant="primary" icon="camera" label={L.join} onPress={() => onJoin(c.id)} /> : null}
          {canCancel ? <ZBtn variant="danger" label={L.cancelClass} onPress={() => onCancel(c.id)} /> : null}
        </SessionActions>
      ) : (
        <SessionActions>{null}</SessionActions>
      )}
    </View>
  );
}
