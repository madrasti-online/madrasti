/**
 * Drawer body "Quick student note" — exact port of the zip's `studentNoteForm()`
 * (pages/studentNoteForm.js). "Share with guardian" is a toggle (project rule).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import { InputField, SelectField, ToggleRow } from "./parts";

export type StudentNoteValues = { studentId: string; type: string; note: string; shareWithGuardian: boolean };

export type StudentNoteDrawerProps = {
  students: { value: string; label: string }[];
  onSave: (v: StudentNoteValues) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  student: "Student",
  type: "Type",
  progress: "Progress note",
  behaviour: "Behaviour note",
  attendance: "Attendance concern",
  positive: "Positive recognition",
  note: "Note",
  placeholder: "Short factual note...",
  share: "Share with guardian",
  save: "Save note",
};

export function StudentNoteDrawer(p: StudentNoteDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [studentId, setStudentId] = useState(p.students[0]?.value ?? "");
  const [type, setType] = useState(L.progress);
  const [note, setNote] = useState("");
  const [share, setShare] = useState(false);
  return (
    <View>
      <SelectField label={L.student} value={studentId} options={p.students} onChange={setStudentId} />
      <SelectField
        label={L.type}
        value={type}
        options={[L.progress, L.behaviour, L.attendance, L.positive].map((v) => ({ value: v, label: v }))}
        onChange={setType}
      />
      <InputField label={L.note} value={note} onChangeText={setNote} placeholder={L.placeholder} multiline />
      <ToggleRow label={L.share} value={share} onValueChange={setShare} />
      <Button label={L.save} onPress={() => p.onSave({ studentId, type, note, shareWithGuardian: share })} />
    </View>
  );
}
