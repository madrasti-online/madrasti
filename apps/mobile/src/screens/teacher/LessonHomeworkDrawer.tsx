/**
 * Drawer body "Create weekly homework" — exact port of the zip's `lessonDrawer('lessonHomework')`
 * with `bundleRecipients()`, `filterLessonLibrary()` and the checks of `createLessonHomework()`
 * (pages/lessonDrawer.js, bundleRecipients.js, filterLessonLibrary.js, createLessonHomework.js).
 * Lesson / student checkboxes are toggles (project rule).
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Button, Chip } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { toIsoDate } from "./WorkFormDrawer";
import { FormGrid, InputField, Muted, SectionHeadRow, SelectField, Toggle } from "./parts";
import type { LessonLibraryItem, TeacherClass } from "./types";

export type LessonHomeworkValues = {
  name: string;
  week: number;
  classId: string;
  /** yyyy-mm-dd */
  due: string;
  lessons: string[];
  recipients: string[];
};

export type LessonHomeworkDrawerProps = {
  classes: TeacherClass[];
  library: LessonLibraryItem[];
  defaultWeek?: number;
  /** shown as the native date input does (mm/dd/yyyy) */
  defaultDue?: string;
  onSubmit: (v: LessonHomeworkValues) => void;
  onToast: (msg: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  name: "Homework name",
  namePlaceholder: "e.g. Week 50 · Quran revision",
  week: "Week",
  due: "Due date",
  cls: "Class",
  recipients: "Recipients",
  allStudents: "All students in this class",
  selectedStudents: "Selected students",
  studentsIn: "students in",
  selectLessons: "Select lessons",
  library: "Library",
  search: "Search lessons",
  searchPlaceholder: "Search title or subject",
  min: "min",
  assign: "Assign homework",
  invalid: "Add a name, week, due date and at least one lesson",
  noStudents: "Choose at least one student",
};

/** `.lesson-choice` — row, gap 12, padding 14/0, 1px line; b 16px, small 12px muted mt 4. */
function LessonChoice({ on, onToggle, title, sub }: { on: boolean; onToggle: () => void; title: string; sub?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line }}
    >
      <Toggle value={on} onValueChange={onToggle} label={title} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 16, fontWeight: sub ? "700" : "400", color: colors.ink }}>{title}</Text>
        {sub ? <Text style={{ fontSize: 12, marginTop: 4, color: colors.muted }}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

export function LessonHomeworkDrawer(p: LessonHomeworkDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [name, setName] = useState("");
  const [week, setWeek] = useState(String(p.defaultWeek ?? 50));
  const [due, setDue] = useState(p.defaultDue ?? "12/13/2026");
  const [classId, setClassId] = useState(p.classes[0]?.id ?? "");
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [students, setStudents] = useState<string[]>([]);
  const [lessons, setLessons] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const c = p.classes.find((x) => x.id === classId) ?? p.classes[0];
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = () => {
    const n = name.trim();
    const w = Number(week.trim());
    const iso = toIsoDate(due);
    const chosen = lessons.filter((id) => p.library.some((l) => l.id === id));
    if (!n || !Number.isInteger(w) || w < 1 || w > 53 || !iso || !chosen.length) return p.onToast(L.invalid);
    const requested = audience === "all" ? (c?.students.map((s) => s.id) ?? []) : students;
    const recipients = [...new Set(requested)].filter((id) => c?.students.some((s) => s.id === id));
    if (!recipients.length) return p.onToast(L.noStudents);
    p.onSubmit({ name: n, week: w, classId, due: iso, lessons: chosen, recipients });
  };

  const query = q.toLowerCase();
  return (
    <View>
      <InputField label={L.name} value={name} onChangeText={setName} placeholder={L.namePlaceholder} maxLength={160} />
      <FormGrid>
        <InputField label={L.week} value={week} onChangeText={setWeek} keyboardType="number-pad" />
        <InputField label={L.due} value={due} onChangeText={setDue} placeholder="mm/dd/yyyy" trailingIcon="cal" />
      </FormGrid>
      <SelectField
        label={L.cls}
        value={classId}
        options={p.classes.map((x) => ({ value: x.id, label: x.name }))}
        onChange={(v) => {
          setClassId(v);
          setStudents([]);
        }}
      />
      <SelectField<"all" | "selected">
        label={L.recipients}
        value={audience}
        options={[
          { value: "all", label: L.allStudents },
          { value: "selected", label: L.selectedStudents },
        ]}
        onChange={setAudience}
      />
      <View>
        {audience === "all" ? (
          <Muted>{`${c?.students.length ?? 0} ${L.studentsIn} ${c?.name ?? ""}`}</Muted>
        ) : (
          c?.students.map((s) => (
            <LessonChoice key={s.id} title={s.name} on={students.includes(s.id)} onToggle={() => setStudents((l) => flip(l, s.id))} />
          ))
        )}
      </View>
      <SectionHeadRow title={L.selectLessons} style={{ marginTop: 22 }} right={<Chip tone="blue">{L.library}</Chip>} />
      <InputField label={L.search} value={q} onChangeText={setQ} placeholder={L.searchPlaceholder} />
      {p.library
        .filter((l) => `${l.name} ${l.subject}`.toLowerCase().includes(query))
        .map((l) => (
          <LessonChoice
            key={l.id}
            title={l.name}
            sub={`${l.kind} · ${l.mins} ${L.min}`}
            on={lessons.includes(l.id)}
            onToggle={() => setLessons((x) => flip(x, l.id))}
          />
        ))}
      <Button label={L.assign} onPress={submit} />
    </View>
  );
}
