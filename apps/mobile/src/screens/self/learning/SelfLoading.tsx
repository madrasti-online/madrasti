/** Self Study · loading — port of the zip's `selfLoading()`: header, 3 pulsing cards, Retry. */
import React from "react";
import { View } from "react-native";

import { SBtn, SSection, SelfHead, SkeletonCard } from "./parts";

export type SelfLoadingProps = {
  onRetry: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Learn",
  title: "Preparing your learning plan",
  loading: "Loading",
  retry: "Retry",
};

export function SelfLoading(p: SelfLoadingProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SelfHead eyebrow={L.eyebrow} title={L.title} />
      <View accessibilityRole="progressbar" accessibilityLabel={L.loading} style={{ gap: 16, marginTop: 6 }}>
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </View>
      <SSection>
        <SBtn full label={L.retry} onPress={p.onRetry} />
      </SSection>
    </View>
  );
}
