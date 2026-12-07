/**
 * Teacher · Student — exact port of the zip's `studentPage()` (pages/studentPage.js).
 */
import React from "react";
import { Text, View } from "react-native";

import { Section } from "../../components/parts";
import { Card, Chip, ListItem, SectionHead } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, H2, Muted, Quick, QuickGrid, SquareAvatar, TagChips } from "./parts";
import { initialsOf, needsAttention, type StudentLogEntry, type TeacherStudent } from "./types";

export type TeacherStudentPageProps = {
  student: TeacherStudent;
  className: string;
  log: StudentLogEntry[];
  onBack: () => void;
  onAssignWork: () => void;
  onWriteReport: () => void;
  onEditTags: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  onTrack: "On track",
  attendance: "Attendance",
  homeworkDone: "Homework done",
  assignWork: "Assign work",
  assignWorkSub: "Homework or extra task",
  writeReport: "Write report",
  reportFor: "Progress report for",
  editTags: "Edit tags",
  editTagsSub: "Flag attention needs",
  activityFor: "Activity for",
  noActivity: "No work or reports yet.",
  resource: "Resource:",
};

export function TeacherStudentPage(p: TeacherStudentPageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const s = p.student;
  const first = s.name.split(" ")[0];
  return (
    <View>
      <Btn variant="soft" label={`← ${p.className}`} onPress={p.onBack} style={{ marginBottom: 10, alignSelf: "flex-start" }} />
      <Card pad="list" style={{ alignItems: "center" }}>
        <View style={{ marginBottom: 8 }}>
          <SquareAvatar initials={initialsOf(s.name)} tone={needsAttention(s) ? "brand" : "blue"} size={56} fontSize={18} />
        </View>
        <H2 center>{s.name}</H2>
        <Muted style={{ textAlign: "center" }}>{p.className}</Muted>
        <View style={{ marginTop: 8, alignSelf: "stretch" }}>
          {s.tags.length ? (
            <TagChips tags={s.tags} gap={0} center />
          ) : (
            <View style={{ alignItems: "center" }}>
              <Chip tone="good">{L.onTrack}</Chip>
            </View>
          )}
        </View>
      </Card>

      <Section>
        <QuickGrid>
          <Quick title={`${s.att}%`} subtitle={L.attendance} />
          <Quick title={s.hw} subtitle={L.homeworkDone} />
        </QuickGrid>
      </Section>

      <Section>
        <QuickGrid>
          <Quick icon="file" title={L.assignWork} subtitle={L.assignWorkSub} onPress={p.onAssignWork} />
          <Quick icon="chart" title={L.writeReport} subtitle={`${L.reportFor} ${first}`} onPress={p.onWriteReport} />
          <Quick icon="bell" title={L.editTags} subtitle={L.editTagsSub} onPress={p.onEditTags} />
        </QuickGrid>
      </Section>

      <Section>
        <Card pad="list">
          <SectionHead title={`${L.activityFor} ${first}`} />
          {p.log.length ? (
            p.log.map((l, i) => (
              <View
                key={i}
                style={{ borderBottomWidth: i === p.log.length - 1 ? 0 : 1, borderBottomColor: colors.line, paddingBottom: 12 }}
              >
                <ListItem
                  icon={l.k === "report" ? "chart" : "file"}
                  tone={l.k === "report" ? "blue" : "amber"}
                  title={l.t}
                  subtitle={l.d}
                  last
                />
                {l.text ? <Text style={{ fontSize: 12, lineHeight: 19.2, color: colors.ink }}>{l.text}</Text> : null}
                {l.resource ? <Muted style={{ lineHeight: 19.2 }}>{`${L.resource} ${l.resource}`}</Muted> : null}
              </View>
            ))
          ) : (
            <Muted>{L.noActivity}</Muted>
          )}
        </Card>
      </Section>
    </View>
  );
}
