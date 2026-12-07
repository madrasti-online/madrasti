/**
 * Teacher · Home — exact port of the zip's `teacherHome()` (pages/teacherHome.js).
 * Presentational: data and handlers come in through props.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { Card, Chip, Eyebrow, Hero, Kpi, ListItem, SectionHead, Title, type Tone } from "../../components/ui";
import type { IconName } from "../../components/icons/Icon";
import { Btn, GreetingRow, Quick, QuickGrid } from "./parts";

export type TeacherTodayItem = { id: string; title: string; sub: string; icon: IconName; tone?: Tone; chip?: string };

export type TeacherHomeProps = {
  /** "Good evening, Mariam" */
  title: string;
  next: { title: string; sub: string };
  kpis: { classesToday: string; toReview: string; messages: string };
  today: TeacherTodayItem[];
  /** "11 submissions waiting" */
  reviewSub: string;
  onTakeAttendance: () => void;
  onOpenClass: () => void;
  onFullSchedule: () => void;
  onAssignHomework: () => void;
  onReview: () => void;
  onMessage: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Teacher workspace",
  nextClass: "Next class",
  takeAttendance: "Take attendance",
  openClass: "Open class",
  classesToday: "Classes today",
  toReview: "To review",
  messages: "Messages",
  today: "Today",
  fullSchedule: "Full schedule",
  attendance: "Attendance",
  attendanceSub: "Take class attendance",
  assignHomework: "Assign homework",
  assignHomeworkSub: "Select library lessons",
  reviewWork: "Review work",
  message: "Message",
  messageSub: "Guardian or admin",
};

export function TeacherHome(p: TeacherHomeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <GreetingRow>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{p.title}</Title>
      </GreetingRow>

      <Hero role="teacher" eyebrow={L.nextClass} title={p.next.title} titleSize={19} subtitle={p.next.sub}>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
          <Btn variant="onHero" label={L.takeAttendance} onPress={p.onTakeAttendance} />
          <Btn variant="ghostHero" label={L.openClass} onPress={p.onOpenClass} />
        </View>
      </Hero>

      <Section>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Kpi icon="book" label={L.classesToday} value={p.kpis.classesToday} tone="brand" />
          <Kpi icon="file" label={L.toReview} value={p.kpis.toReview} tone="saffron" />
          <Kpi icon="msg" label={L.messages} value={p.kpis.messages} tone="sky" />
        </View>
      </Section>

      <Section>
        <Card pad="list">
          <SectionHead title={L.today} actionLabel={L.fullSchedule} onAction={p.onFullSchedule} />
          {p.today.map((t, i) => (
            <ListItem
              key={t.id}
              icon={t.icon}
              tone={t.tone}
              title={t.title}
              subtitle={t.sub}
              right={t.chip ? <Chip tone="good">{t.chip}</Chip> : undefined}
              last={i === p.today.length - 1}
            />
          ))}
        </Card>
      </Section>

      <Section>
        <QuickGrid>
          <Quick icon="check" title={L.attendance} subtitle={L.attendanceSub} onPress={p.onTakeAttendance} />
          <Quick icon="plus" title={L.assignHomework} subtitle={L.assignHomeworkSub} onPress={p.onAssignHomework} />
          <Quick icon="file" title={L.reviewWork} subtitle={p.reviewSub} onPress={p.onReview} />
          <Quick icon="msg" title={L.message} subtitle={L.messageSub} onPress={p.onMessage} />
        </QuickGrid>
      </Section>
    </View>
  );
}
