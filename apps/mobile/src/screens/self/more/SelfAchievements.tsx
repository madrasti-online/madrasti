/** Self Study · Achievements — exact port of the zip's `selfAchievements()`. */
import React from "react";
import { View } from "react-native";

import { Section } from "../../../components/parts";
import { useTheme } from "../../../theme/ThemeContext";
import { SBadge, SBadgeGrid, SEyebrow, SH2, SHead, SHero, SelfArt } from "./parts";
import type { SelfBadgeItem } from "./SelfProgress";

export type SelfAchievementsProps = {
  stars: number;
  badges: SelfBadgeItem[];
  onBack: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Achievements",
  title: "My achievements",
  back: "Back",
  stars: "Stars",
  earned: "Earned",
  locked: "Locked",
};

export function SelfAchievements(p: SelfAchievementsProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SHero style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexShrink: 1 }}>
          <SEyebrow color={colors.saffron}>{L.stars}</SEyebrow>
          <SH2 color={colors.onBrand}>{p.stars} ⭐</SH2>
        </View>
        <SelfArt icon="crown" big />
      </SHero>
      <Section>
        <SBadgeGrid>
          {p.badges.map((b) => (
            <SBadge key={b.name} icon={b.icon} name={b.name} earned={b.earned} sub={b.earned ? L.earned : L.locked} />
          ))}
        </SBadgeGrid>
      </Section>
    </View>
  );
}
