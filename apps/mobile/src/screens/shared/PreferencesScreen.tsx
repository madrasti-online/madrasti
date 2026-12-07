/**
 * Preferences — exact port of the zip's `preferencesPage()` + `savePreferences()`:
 * Appearance field (theme segment + student style), Language select, three `.preference-row`s
 * (zip checkboxes → Switch toggles, project rule) and the full primary "Save preferences" button.
 * `onSave(values)` = savePreferences (zip toasts "Preferences updated for this preview").
 */
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import type { ThemePref } from "../../theme/ThemeContext";
import { StudentStyleControl, ThemeControl, type AppearanceLabels, type StudentStyle } from "./Appearance";
import { MenuHeading } from "./menu";
import { FieldLabel, PreferenceRow, SelectField } from "./parts";

export type UserPreferences = { language: "English" | "Arabic"; email: boolean; push: boolean; reduced: boolean };

const defaultLabels = {
  title: "Preferences",
  appearance: "Appearance",
  language: "Language",
  english: "English",
  arabic: "Arabic",
  email: "Email notifications",
  push: "Push notifications",
  reduced: "Reduce animations",
  save: "Save preferences",
};

export function PreferencesScreen({
  value,
  onSave,
  theme,
  onThemeChange,
  studentStyle,
  onStudentStyleChange,
  onBack,
  labels,
}: {
  /** Saved preferences (zip default: English, email on, push on, reduced off). */
  value?: UserPreferences;
  onSave: (v: UserPreferences) => void;
  theme: ThemePref;
  onThemeChange: (t: ThemePref) => void;
  studentStyle?: StudentStyle;
  onStudentStyleChange?: (s: StudentStyle) => void;
  onBack: () => void;
  labels?: Partial<typeof defaultLabels> & AppearanceLabels & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const initial = value ?? { language: "English", email: true, push: true, reduced: false };
  const [v, setV] = useState<UserPreferences>(initial);
  useEffect(() => {
    if (value) setV(value);
  }, [value]);

  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <View style={{ marginBottom: 12 }}>
        <FieldLabel>{L.appearance}</FieldLabel>
        <ThemeControl value={theme} onChange={onThemeChange} labels={labels} />
        {studentStyle && onStudentStyleChange ? (
          <StudentStyleControl value={studentStyle} onChange={onStudentStyleChange} labels={labels} />
        ) : null}
      </View>
      <SelectField
        label={L.language}
        value={v.language}
        options={[
          { id: "English", label: L.english },
          { id: "Arabic", label: L.arabic },
        ]}
        onChange={(id) => setV((x) => ({ ...x, language: id as UserPreferences["language"] }))}
      />
      <PreferenceRow label={L.email} value={v.email} onChange={(b) => setV((x) => ({ ...x, email: b }))} />
      <PreferenceRow label={L.push} value={v.push} onChange={(b) => setV((x) => ({ ...x, push: b }))} />
      <PreferenceRow label={L.reduced} value={v.reduced} onChange={(b) => setV((x) => ({ ...x, reduced: b }))} />
      <Button label={L.save} onPress={() => onSave(v)} />
    </View>
  );
}
