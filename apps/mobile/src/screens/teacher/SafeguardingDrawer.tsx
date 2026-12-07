/**
 * Drawer body "Safeguarding escalation" — exact port of the zip's `safeguardingForm()`
 * (pages/safeguardingForm.js).
 */
import React, { useState } from "react";
import { Text, View } from "react-native";

import { Button, Card } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { InputField, Muted, SelectField } from "./parts";

export type SafeguardingValues = { studentId: string; concern: string; details: string };

export type SafeguardingDrawerProps = {
  students: { value: string; label: string }[];
  onEscalate: (v: SafeguardingValues) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  restricted: "Restricted action",
  restrictedText: "Use only for child-safety concerns. This creates an audited case visible to authorised safeguarding staff.",
  student: "Student",
  concern: "Concern",
  childSafety: "Child safety concern",
  bullying: "Bullying",
  behaviour: "Inappropriate behaviour",
  other: "Other safeguarding concern",
  what: "What happened?",
  placeholder: "Record factual information only...",
  submit: "Escalate securely",
};

export function SafeguardingDrawer(p: SafeguardingDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const [studentId, setStudentId] = useState(p.students[0]?.value ?? "");
  const [concern, setConcern] = useState(L.childSafety);
  const [details, setDetails] = useState("");
  return (
    <View>
      <Card>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink }}>{L.restricted}</Text>
        <Muted style={{ marginTop: 5 }}>{L.restrictedText}</Muted>
      </Card>
      <SelectField label={L.student} value={studentId} options={p.students} onChange={setStudentId} style={{ marginTop: 12 }} />
      <SelectField
        label={L.concern}
        value={concern}
        options={[L.childSafety, L.bullying, L.behaviour, L.other].map((v) => ({ value: v, label: v }))}
        onChange={setConcern}
      />
      <InputField label={L.what} value={details} onChangeText={setDetails} placeholder={L.placeholder} multiline />
      <Button label={L.submit} onPress={() => p.onEscalate({ studentId, concern, details })} />
    </View>
  );
}
