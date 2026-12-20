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

export type StudentProgressCourse = {
  subject: string;
  subjectLabel: string;
  title: string;
  summary: string;
  percent?: number | null;
};

export type StudentProgressSection = {
  title: string;
  course: StudentProgressCourse;
  reports?: StudentReport[];
};

export type StudentProgressProps = {
  /** Ring card: `data-subject` comes from `subjectOf(subject)`. */
  course?: StudentProgressCourse;
  reports?: StudentReport[];
  /** When set, each subject is shown under its own title. */
  sections?: StudentProgressSection[];
  onDownload: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Learning",
  title: "Progress",
  reports: "Reports & certificates",
  download: "Download",
};

function CourseCard({ course }: { course: StudentProgressCourse }) {
  const c = useStudentColors();
  const subject = subjectOf(course.subject);
  const pct = course.percent == null ? null : Math.round(course.percent);
  return (
    <Card subject={subject}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        {pct != null ? <Ring value={pct} label={`${pct}%`} size={72} color={subjectColors(c, subject).fg} display={false} /> : null}
        <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>
          <SubjectTag subject={subject} label={course.subjectLabel} />
          <H2>{course.title}</H2>
          <Muted>{course.summary}</Muted>
        </View>
      </View>
    </Card>
  );
}

export function StudentProgress(p: StudentProgressProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const sections =
    p.sections && p.sections.length
      ? p.sections
      : p.course
        ? [{ title: "", course: p.course, reports: p.reports || [] }]
        : [];
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={L.title} />
      {sections.map((section, index) => {
        const reports = section.reports || [];
        return (
          <Section key={`${section.title}-${index}`} style={index === 0 ? { marginTop: 0 } : undefined}>
            {section.title ? <SectionHead title={section.title} /> : null}
            <CourseCard course={section.course} />
            {reports.length ? (
              <Card style={{ marginTop: 12 }}>
                <SectionHead title={L.reports} />
                {reports.map((r, i) => (
                  <ListItem
                    key={r.id}
                    icon={r.icon}
                    tone={r.tone}
                    title={r.title}
                    subtitle={r.subtitle}
                    last={i === reports.length - 1}
                    right={<Btn label={L.download} onPress={() => p.onDownload(r.id)} />}
                  />
                ))}
              </Card>
            ) : null}
          </Section>
        );
      })}
    </StudentPage>
  );
}
