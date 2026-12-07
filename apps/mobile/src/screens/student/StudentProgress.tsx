/** Student (school) · Progress — exact port of the zip's `studentProgress()`. */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import {
  Btn,
  Card,
  Greeting,
  H2,
  ListItem,
  Muted,
  Ring,
  Section,
  SectionHead,
  StudentPage,
  SubjectTag,
  subjectColors,
  subjectOf,
  type SoftTone,
} from "./parts";
import { useStudentColors } from "./StudentStyleContext";

export type StudentReport = {
  id: string;
  icon: IconName;
  tone?: SoftTone;
  title: string;
  subtitle: string;
};

export type StudentProgressProps = {
  /** Ring card: `data-subject` comes from `subjectOf(subject)`. */
  course: { subject: string; subjectLabel: string; title: string; summary: string; percent?: number | null };
  reports: StudentReport[];
  onDownload: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Learning",
  title: "Progress",
  reports: "Reports & certificates",
  download: "Download",
};

export function StudentProgress(p: StudentProgressProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = useStudentColors();
  const subject = subjectOf(p.course.subject);
  const pct = p.course.percent == null ? null : Math.round(p.course.percent);
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={L.title} />
      <Card subject={subject}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          {pct != null ? <Ring value={pct} label={`${pct}%`} size={72} color={subjectColors(c, subject).fg} display={false} /> : null}
          <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
            <SubjectTag subject={subject} label={p.course.subjectLabel} />
            <H2>{p.course.title}</H2>
            <Muted>{p.course.summary}</Muted>
          </View>
        </View>
      </Card>

      <Section>
        <Card>
          <SectionHead title={L.reports} />
          {p.reports.map((r, i) => (
            <ListItem
              key={r.id}
              icon={r.icon}
              tone={r.tone}
              title={r.title}
              subtitle={r.subtitle}
              last={i === p.reports.length - 1}
              right={<Btn label={L.download} onPress={() => p.onDownload(r.id)} />}
            />
          ))}
        </Card>
      </Section>
    </StudentPage>
  );
}
