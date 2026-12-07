/**
 * Language — exact port of the zip's `languagePage()` + `setLanguage()`: heading "Language / اللغة"
 * and an English / العربية segment. `onChange` = setLanguage.
 */
import React from "react";
import { View } from "react-native";

import { MenuHeading } from "./menu";
import { SegmentControl } from "./parts";

export type AppLanguage = "English" | "Arabic";

const defaultLabels = { title: "Language / اللغة", english: "English", arabic: "العربية" };

export function LanguageScreen({
  value,
  onChange,
  onBack,
  labels,
}: {
  value: AppLanguage;
  onChange: (l: AppLanguage) => void;
  onBack: () => void;
  labels?: Partial<typeof defaultLabels> & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <SegmentControl<AppLanguage>
        value={value}
        onChange={onChange}
        options={[
          { id: "English", label: L.english },
          { id: "Arabic", label: L.arabic },
        ]}
      />
    </View>
  );
}
