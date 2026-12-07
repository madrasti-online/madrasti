/**
 * Drawer bodies built on the zip's `workForm(target, label)` + `assignWork(target)`
 * (pages/workForm.js, assignWork.js, extraDrawer.js, openDrawer 'homework'):
 *  - "Homework for all" (hwAll), "Extra work" (hwExtra), "Assign work" (hwStudent)
 *  - "Create homework" (homework) — same form with a Class select on top (changeAssignmentClass).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import { FileField, FormGrid, InputField, SelectField } from "./parts";

export type WorkTarget = "all" | "extra" | "one";
export type WorkFormValues = {
  type: string;
  title: string;
  /** yyyy-mm-dd */
  due: string;
  submission: string;
  instructions: string;
  resource: string;
};

export type WorkFormDrawerProps = {
  target: WorkTarget;
  /** button label, e.g. "Add for whole class", "Add for 2 students", "Assign to Adam", "Add homework for all" */
  submitLabel: string;
  onSubmit: (v: WorkFormValues) => void;
  onToast: (msg: string) => void;
  onPickResource?: () => Promise<string | undefined> | string | undefined | void;
  /** "Create homework" drawer: class picker above the form */
  classOptions?: { value: string; label: string }[];
  classId?: string;
  onChangeClass?: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  cls: "Class",
  type: "Type",
  homework: "Homework",
  extra: "Extra work",
  revision: "Revision task",
  title: "Title",
  titlePlaceholder: "e.g. Revise Surah Al-Mulk 1–10",
  due: "Due date",
  datePlaceholder: "mm/dd/yyyy",
  submission: "Submission",
  fileUpload: "File upload",
  noSubmission: "No submission",
  instructions: "Instructions",
  instructionsPlaceholder: "Assignment details",
  resource: "Resource",
  needTitle: "Add a title first",
  needDue: "Choose a due date",
};

/** "12/13/2026" (as the native date input shows) → "2026-12-13". */
export function toIsoDate(v: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());
  if (m) return `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : "";
}

export function WorkFormDrawer(p: WorkFormDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [type, setType] = useState(p.target === "extra" ? L.extra : L.homework);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [submission, setSubmission] = useState(L.fileUpload);
  const [instructions, setInstructions] = useState("");
  const [resource, setResource] = useState("");

  const submit = () => {
    const t = title.trim();
    if (!t) return p.onToast(L.needTitle);
    const iso = toIsoDate(due);
    if (!iso) return p.onToast(L.needDue);
    p.onSubmit({ type, title: t, due: iso, submission, instructions: instructions.trim(), resource });
  };

  const pick = async () => {
    const name = await p.onPickResource?.();
    if (typeof name === "string") setResource(name);
  };

  return (
    <View>
      {p.classOptions && p.classId ? (
        <SelectField label={L.cls} value={p.classId} options={p.classOptions} onChange={(v) => p.onChangeClass?.(v)} />
      ) : null}
      <SelectField
        label={L.type}
        value={type}
        options={[L.homework, L.extra, L.revision].map((v) => ({ value: v, label: v }))}
        onChange={setType}
      />
      <InputField label={L.title} value={title} onChangeText={setTitle} placeholder={L.titlePlaceholder} maxLength={160} />
      <FormGrid>
        <InputField label={L.due} value={due} onChangeText={setDue} placeholder={L.datePlaceholder} trailingIcon="cal" />
        <SelectField
          label={L.submission}
          value={submission}
          options={[L.fileUpload, L.noSubmission].map((v) => ({ value: v, label: v }))}
          onChange={setSubmission}
        />
      </FormGrid>
      <InputField label={L.instructions} value={instructions} onChangeText={setInstructions} placeholder={L.instructionsPlaceholder} multiline />
      <FileField label={L.resource} fileName={resource} onPick={() => void pick()} />
      <Button label={p.submitLabel} onPress={submit} />
    </View>
  );
}
