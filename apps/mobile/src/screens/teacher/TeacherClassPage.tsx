/**
 * Teacher · Class roster — exact port of the zip's `classPage()` (pages/classPage.js) with
 * `setFilter()`, `toggleSel()` and `tagChips()`. The roster checkbox is a toggle (project rule).
 */
import React from "react";
import { Pressable, View } from "react-native";

import { Section } from "../../components/parts";
import { Card, Eyebrow, Segment, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, GreetingRow, ListBody, Muted, Quick, QuickGrid, SquareAvatar, TagChips, Toggle } from "./parts";
import { initialsOf, needsAttention, type TeacherClass } from "./types";

export type ClassFilter = "all" | "attention";

export type TeacherClassPageProps = {
  cls: TeacherClass;
  filter: ClassFilter;
  onFilter: (f: ClassFilter) => void;
  selected: string[];
  onToggleSelect: (studentId: string) => void;
  onBack: () => void;
  onOpenStudent: (studentId: string) => void;
  onHomeworkAll: () => void;
  /** only called with a selection; without one the zip shows `noSelectionToast` */
  onExtraWork: () => void;
  onToast: (msg: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  back: "← My classes",
  students: "students",
  homeworkAll: "Homework for all",
  homeworkAllSub: "Send to whole class",
  extraWork: "Extra work",
  extraSelected: "For selected students",
  extraNone: "No students selected",
  noSelectionToast: "Tick students below first",
  all: "All",
  needsAttention: "Needs attention",
  attendance: "Attendance",
  homework: "Homework",
  noneFlagged: "No students flagged",
};

export function TeacherClassPage(p: TeacherClassPageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const c = p.cls;
  const sel = p.selected;
  const list = p.filter === "attention" ? c.students.filter(needsAttention) : c.students;
  const nAtt = c.students.filter(needsAttention).length;
  return (
    <View>
      <Btn variant="soft" label={L.back} onPress={p.onBack} style={{ marginBottom: 10, alignSelf: "flex-start" }} />
      <GreetingRow>
        <Eyebrow>{`${c.time} · ${c.students.length} ${L.students}`}</Eyebrow>
        <Title>{c.name}</Title>
      </GreetingRow>

      <QuickGrid>
        <Quick icon="file" title={L.homeworkAll} subtitle={L.homeworkAllSub} onPress={p.onHomeworkAll} />
        <Quick
          icon="plus"
          title={`${L.extraWork}${sel.length ? ` (${sel.length})` : ""}`}
          subtitle={sel.length ? L.extraSelected : L.extraNone}
          onPress={() => (sel.length ? p.onExtraWork() : p.onToast(L.noSelectionToast))}
        />
      </QuickGrid>

      <Section>
        <Segment<ClassFilter>
          options={[
            { id: "all", label: `${L.all} (${c.students.length})` },
            { id: "attention", label: `${L.needsAttention} (${nAtt})` },
          ]}
          value={p.filter}
          onChange={p.onFilter}
        />
      </Section>

      <Section>
        <Card pad="list">
          {list.length ? (
            list.map((s, i) => (
              <View
                key={s.id}
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 10,
                  paddingVertical: 12,
                  borderBottomWidth: i === list.length - 1 ? 0 : 1,
                  borderBottomColor: colors.line,
                }}
              >
                <View style={{ marginTop: 10 }}>
                  <Toggle value={sel.includes(s.id)} onValueChange={() => p.onToggleSelect(s.id)} label={`Select ${s.name}`} />
                </View>
                <Pressable
                  onPress={() => p.onOpenStudent(s.id)}
                  accessibilityLabel={`Open ${s.name}`}
                  style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, flex: 1, minWidth: 0 }}
                >
                  <SquareAvatar initials={initialsOf(s.name)} tone={needsAttention(s) ? "brand" : "blue"} />
                  <ListBody title={s.name} subtitle={`${L.attendance} ${s.att}% · ${L.homework} ${s.hw}`}>
                    {s.tags.length ? (
                      <View style={{ marginTop: 6 }}>
                        <TagChips tags={s.tags} />
                      </View>
                    ) : null}
                  </ListBody>
                  <Muted>›</Muted>
                </Pressable>
              </View>
            ))
          ) : (
            <Muted>{L.noneFlagged}</Muted>
          )}
        </Card>
      </Section>
    </View>
  );
}