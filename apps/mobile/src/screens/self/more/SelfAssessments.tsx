/** Self Study · Assessments & results — exact port of the zip's `selfAssessments()`. */
import React from "react";
import { Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { Icon } from "../../../components/icons/Icon";
import { Chip, toneColors } from "../../../components/ui";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SCard, SHead, SListRow } from "./parts";

export type SelfAssessmentsProps = {
  /** Monthly assessment lesson (`m1`) title and status from selfLessonStatus('m1'). */
  monthly: { id: string; title: string; status: "done" | "current" | "upcoming" | "locked" | null };
  onBack: () => void;
  onOpenLesson: (id: string) => void;
  /** sGo('placement', { placeStep: 0 }) */
  onRetakePlacement: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Assessments",
  title: "Assessments & results",
  back: "Back",
  placementTest: "Placement test",
  placementSub: "Completed · Level A1 recommended",
  done: "Done",
  unit: "{title} · Unit 3",
  ready: "Ready to start",
  completed: "Completed",
  unlocks: "Unlocks after Unit 3 lessons",
  review: "Review",
  start: "Start",
  locked: "Locked",
  retake: "Retake placement test",
};

export function SelfAssessments(p: SelfAssessmentsProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const s = p.monthly.status;
  const amber = toneColors(colors, "amber");
  const open = s === "current" || s === "done";
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SCard>
        <SListRow icon="target" title={L.placementTest} subtitle={L.placementSub} right={<Chip>{L.done}</Chip>} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: amber.bg }}>
            <Icon name="target" size={18} color={amber.fg} strokeWidth={1.9} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{L.unit.replace("{title}", p.monthly.title)}</Text>
            <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>
              {s === "current" ? L.ready : s === "done" ? L.completed : L.unlocks}
            </Text>
          </View>
          {open ? (
            <SBtn label={s === "done" ? L.review : L.start} variant="primary" onPress={() => p.onOpenLesson(p.monthly.id)} />
          ) : (
            <Chip tone="rose">{L.locked}</Chip>
          )}
        </View>
      </SCard>
      <Section>
        <SBtn label={L.retake} full onPress={p.onRetakePlacement} />
      </Section>
    </View>
  );
}
