/**
 * Drawer body "Online classroom" — the zip's `classroomStateForm()` (pages/classroomStateForm.js),
 * opened by Join on a live calendar session. Only the card around the room is ported; the room
 * itself (LiveKit) is rendered elsewhere and is not part of this component.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { Card, Chip } from "../../components/ui";
import { LiveTiming } from "./TeacherCalendar";
import { H2, Muted } from "./parts";
import type { CourseSession } from "./types";

export type ClassroomDrawerProps = {
  /** null / not live → "Class is not live" state */
  session: CourseSession | null;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  notLive: "Class is not live",
  notLiveSub: "Check your calendar for the next lesson.",
  live: "Live",
  preview: "Classroom preview — video connection is not available yet.",
};

export function ClassroomDrawer(p: ClassroomDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = p.session;
  if (!c || c.status !== "live" || c.mode !== "Online") {
    return (
      <View>
        <H2>{L.notLive}</H2>
        <Muted>{L.notLiveSub}</Muted>
      </View>
    );
  }
  return (
    <View>
      <Card>
        <H2>{c.name}</H2>
        <Muted>{`${c.teacher} · ${c.time}`}</Muted>
        <View style={{ alignSelf: "flex-start" }}>
          <Chip tone="good">{L.live}</Chip>
        </View>
        <LiveTiming session={c} />
      </Card>
      <Section>
        <Muted>{L.preview}</Muted>
      </Section>
    </View>
  );
}
