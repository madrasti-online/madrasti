/**
 * Drawer `bundleLesson` content — the zip's `lessonDrawer('bundleLesson')` for the student
 * (`openBundleLesson(id)` → question + radio choices → `completeBundleLesson()`).
 * Head: title = lesson name, subtitle = `${kind} · demo lesson`.
 */
import React from "react";
import { View } from "react-native";

import { Btn, H2, RadioRow, Section } from "./parts";

export const bundleLessonDrawerHead = (name: string, kind: string, suffix = "demo lesson") => ({
  title: name,
  subtitle: `${kind} · ${suffix}`,
});

export type BundleLessonDrawerProps = {
  question: string;
  choices: string[];
  /** Selected choice index (`input[name="lessonAnswer"]:checked`), or null. */
  selected: number | null;
  onSelect: (i: number) => void;
  /** `completeBundleLesson()` — the app checks the answer and toasts. */
  onComplete: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { complete: "Complete demo lesson" };

export function BundleLessonDrawer(p: BundleLessonDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <H2>{p.question}</H2>
      <Section>
        {p.choices.map((c, i) => (
          <RadioRow key={i} label={c} checked={p.selected === i} onPress={() => p.onSelect(i)} />
        ))}
      </Section>
      <Btn variant="primary" full label={L.complete} onPress={p.onComplete} />
    </View>
  );
}
