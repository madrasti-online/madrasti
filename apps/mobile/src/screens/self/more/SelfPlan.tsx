/** Self Study · Learning plan — exact port of the zip's `selfPlan()`. */
import React from "react";
import { View } from "react-native";

import { SBtn, SCard, SHead, SListRow, SMuted } from "./parts";
import type { SelfAccess } from "./SelfProgress";

export type SelfPlanProps = {
  access: SelfAccess;
  dailyGoal: string;
  studyDays: string;
  quranTarget: string;
  arabicLevel: string;
  onBack: () => void;
  /** selfParentGate('Change the learning plan') */
  onChangePlan: (action: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Learning plan",
  title: "My learning plan",
  back: "Back",
  dailyGoal: "Daily goal",
  studyDays: "Study days",
  quranTarget: "Quran target",
  arabicLevel: "Arabic level",
  changePlan: "Change plan",
  gateAction: "Change the learning plan",
  note: "Curriculum changes need a parent.",
};

export function SelfPlan(p: SelfPlanProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const rows = [
    { icon: "target" as const, tone: "brand" as const, title: L.dailyGoal, sub: p.dailyGoal },
    { icon: "cal" as const, tone: "blue" as const, title: L.studyDays, sub: p.studyDays },
    ...(p.access.quran ? [{ icon: "book" as const, tone: "violet" as const, title: L.quranTarget, sub: p.quranTarget }] : []),
    ...(p.access.arabic ? [{ icon: "letters" as const, tone: "amber" as const, title: L.arabicLevel, sub: p.arabicLevel }] : []),
  ];
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SCard>
        {rows.map((r, i) => (
          <SListRow key={r.title} icon={r.icon} tone={r.tone} title={r.title} subtitle={r.sub} last={i === rows.length - 1} />
        ))}
      </SCard>
      <SBtn label={L.changePlan} variant="primary" full onPress={() => p.onChangePlan(L.gateAction)} />
      <SMuted>{L.note}</SMuted>
    </View>
  );
}
