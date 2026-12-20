/**
 * Self Study · Learn tab — port of the zip's `selfLearn()`: header, Arabic/Quran segment, then
 * `selfArabicJourney()` or `selfQuranDash()` (or `selfLockedState()` when not in the plan).
 */
import React from "react";
import { View } from "react-native";

import { Segment } from "../../../components/ui";
import { SelfHead } from "./parts";
import { SelfArabicJourney, type SelfArabicJourneyProps } from "./SelfArabicJourney";
import { SelfLockedState } from "./SelfLockedState";
import { SelfQuranDash, type SelfQuranDashProps } from "./SelfQuranDash";
import type { SelfAccess } from "./types";

export type SelfLearnTab = "arabic" | "quran";

export type SelfLearnProps = {
  tab: SelfLearnTab;
  onTab: (t: SelfLearnTab) => void;
  access: SelfAccess;
  /** Subscription status is "expired" (changes the locked-state text). */
  expired?: boolean;
  onSeePlans: () => void;
  arabic: Omit<SelfArabicJourneyProps, "labels">;
  quran: Omit<SelfQuranDashProps, "labels">;
  /** Live Quran body. When set, it replaces the dash so the screen is not filled twice. */
  quranContent?: React.ReactNode;
  labels?: Partial<typeof defaultLabels>;
  arabicLabels?: SelfArabicJourneyProps["labels"];
  quranLabels?: SelfQuranDashProps["labels"];
};

const defaultLabels = {
  eyebrow: "Learn",
  title: "My learning",
  arabicLearning: "Arabic Learning",
  quranLearning: "Quran Learning",
};

export function SelfLearn(p: SelfLearnProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SelfHead eyebrow={L.eyebrow} title={L.title} />
      <Segment
        options={[
          { id: "arabic", label: L.arabicLearning },
          { id: "quran", label: L.quranLearning },
        ]}
        value={p.tab}
        onChange={p.onTab}
      />
      {p.tab === "arabic" ? (
        p.access.arabic ? (
          <SelfArabicJourney {...p.arabic} labels={p.arabicLabels} />
        ) : (
          <SelfLockedState kind={L.arabicLearning} expired={Boolean(p.expired)} onSeePlans={p.onSeePlans} />
        )
      ) : p.access.quran ? (
        p.quranContent ?? <SelfQuranDash {...p.quran} labels={p.quranLabels} />
      ) : (
        <SelfLockedState kind={L.quranLearning} expired={Boolean(p.expired)} onSeePlans={p.onSeePlans} />
      )}
    </View>
  );
}
