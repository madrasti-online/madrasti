/**
 * Self Study · Learn tab — port of the zip's `selfLearn()`: header, Arabic/Quran segment, then
 * `selfArabicJourney()` or `selfQuranDash()` (or `selfLockedState()` when not in the plan).
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { useI18n } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import { useFocusMode } from "./focusMode";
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
  const { colors } = useTheme();
  const { t } = useI18n();
  const focus = useFocusMode();
  return (
    <View>
      {focus ? null : (
        <>
          <SelfHead
            eyebrow={L.eyebrow}
            title={L.title}
            backLabel={p.tab === "quran" ? t("onboarding.back") : undefined}
            onBack={p.tab === "quran" && p.access.arabic ? () => p.onTab("arabic") : undefined}
          />
          {p.tab === "quran" ? null : (
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
            {([
              { id: "arabic" as const, label: L.arabicLearning },
              { id: "quran" as const, label: L.quranLearning },
            ]).map((item) => {
              const on = p.tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => p.onTab(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    borderRadius: 18,
                    borderWidth: 1.5,
                    borderColor: on ? colors.brand : colors.line,
                    backgroundColor: on ? colors.brandSoft : colors.panel,
                    paddingHorizontal: 12,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 13, textAlign: "center" }}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>
          )}
        </>
      )}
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
