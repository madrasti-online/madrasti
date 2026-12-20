/**
 * Drawer `classroom` content — the zip's `classroomStateForm()` opened by `joinSession(id)`.
 * Only the chrome around a live class (title, Live chip, timers); the room itself is elsewhere.
 */
import React from "react";
import { View } from "react-native";

import { useI18n } from "../../i18n";
import { LiveTiming, canJoinSession, type LiveSession } from "./live";
import { Card, Chip, H2, Muted } from "./parts";
import { useStudentColors } from "./StudentStyleContext";

/** `openDrawer('classroom')` head. */
export const classroomDrawerHead = { title: "Online classroom", subtitle: "BigBlueButton class journey" };

export type ClassroomDrawerProps = {
  session?: LiveSession | null;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  notLive: "Class is not live",
  notLiveSub: "Check your calendar for the next lesson.",
  live: "Live",
  preview: "Classroom preview — video connection is not available yet.",
  elapsed: "Elapsed",
  remaining: "Remaining",
};

export function ClassroomDrawer(p: ClassroomDrawerProps) {
  const { t, isRtl } = useI18n();
  const L = {
    ...defaultLabels,
    notLive: t("student.class_not_live"),
    notLiveSub: t("student.class_not_live_sub"),
    live: t("student.live"),
    preview: t("student.classroom_preview"),
    elapsed: t("student.elapsed"),
    remaining: t("student.remaining"),
    ...(p.labels || {}),
  };
  const c = useStudentColors();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const s = p.session;
  if (!s || !canJoinSession(s)) {
    return (
      <View>
        <H2>{L.notLive}</H2>
        <Muted style={{ textAlign: align }}>{L.notLiveSub}</Muted>
      </View>
    );
  }
  return (
    <View>
      <Card pad="drawer">
        <H2>{s.name}</H2>
        <Muted style={{ textAlign: align }}>{`${s.teacher} · ${s.time}`}</Muted>
        <Chip style={{ alignSelf: isRtl ? "flex-end" : "flex-start", marginTop: 8 }}>{L.live}</Chip>
        <LiveTiming session={s} color={c.ink} labels={{ elapsed: L.elapsed, remaining: L.remaining }} />
      </Card>
      <Muted style={{ textAlign: align }}>{L.preview}</Muted>
    </View>
  );
}
