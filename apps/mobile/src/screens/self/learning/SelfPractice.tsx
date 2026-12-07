/** Self Study · Practice tab — port of the zip's `selfPractice()` (+ `selfWeak`, `openPractice`). */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { Chip } from "../../../components/ui";
import { useTheme } from "../../../theme/ThemeContext";
import {
  ListBody,
  ListIcon,
  SCard,
  SEyebrow,
  SH2,
  SListItem,
  SMuted,
  SProgress,
  SSection,
  SSectionHead,
  SelfArt,
  SelfHead,
  SelfHero,
  selfTone,
} from "./parts";
import type { SelfPracticeCategory } from "./types";

export type SelfPracticeProps = {
  /** Arabic in the plan (challenge text + weak skills); otherwise Quran-only. */
  arabic: boolean;
  /** Weakest skills (`selfWeak()`), already resolved to their category. */
  weak: SelfPracticeCategory[];
  /** Visible categories (`PRACTICE_CATS` filtered by access). */
  categories: SelfPracticeCategory[];
  stars: number;
  onOpenPractice: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Practice",
  title: "Practice area",
  dailyChallenge: "Daily challenge",
  challengeArabic: "5 words in 2 minutes",
  challengeQuran: "Revise 2 Quran verses",
  challengeSub: "Earn 10 stars · resets at midnight",
  recommended: "Recommended for you",
  weakSkills: "Weak skills",
  practiseToImprove: "practise to improve",
  start: "Start",
  toReview: "to review",
  complete: "complete",
  recommendedTag: "Recommended",
  starsEarned: "stars earned",
  rewards: "Rewards unlock new badges",
};

export function SelfPractice(p: SelfPracticeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <SelfHead eyebrow={L.eyebrow} title={L.title} />
      <SelfHero onPress={() => p.onOpenPractice(p.arabic ? "vocab" : "quran")}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <View style={{ flexShrink: 1 }}>
            <SEyebrow onHero>{L.dailyChallenge}</SEyebrow>
            <SH2 style={{ color: colors.onBrand }}>{p.arabic ? L.challengeArabic : L.challengeQuran}</SH2>
            <SMuted style={{ color: "rgba(255,255,255,0.78)" }}>{L.challengeSub}</SMuted>
          </View>
          <SelfArt icon="spark" size={84} />
        </View>
      </SelfHero>

      <SSection>
        <SCard>
          <SSectionHead title={L.recommended} right={<Chip tone="amber">{L.weakSkills}</Chip>} />
          {p.weak.map((c) => (
            <SListItem
              key={c.id}
              icon={c.icon}
              tone={c.tone}
              title={c.label}
              sub={`${c.pct ?? 0}% · ${L.practiseToImprove}`}
              right={<Chip tone="blue">{L.start}</Chip>}
              onPress={() => p.onOpenPractice(c.id)}
            />
          ))}
        </SCard>
      </SSection>

      <SSection style={{ gap: 12 }}>
        {pairs(p.categories).map((row) => (
          <View key={row[0]!.id} style={{ flexDirection: "row", gap: 12 }}>
            {row.map((c) => (
              <CategoryTile key={c.id} cat={c} L={L} onPress={() => p.onOpenPractice(c.id)} />
            ))}
            {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </SSection>

      <SSection>
        <SCard style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <ListBody title={`${p.stars} ${L.starsEarned}`} sub={L.rewards} />
          <SelfArt icon="star" />
        </SCard>
      </SSection>
    </View>
  );
}

function pairs<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += 2) out.push(items.slice(i, i + 2));
  return out;
}

/** `.self-cat` — tone tile, radius 16 (student style), min-height 166, padding 16, gap 9. */
function CategoryTile({ cat: c, L, onPress }: { cat: SelfPracticeCategory; L: typeof defaultLabels; onPress: () => void }) {
  const { colors } = useTheme();
  const bg = c.tone === "" ? colors.panel : selfTone(colors, c.tone).bg;
  return (
    <Pressable
      onPress={onPress}
      style={[
        {
          flex: 1,
          minWidth: 0,
          backgroundColor: bg,
          borderWidth: 1,
          borderColor: colors.line,
          borderRadius: 16,
          minHeight: 166,
          padding: 16,
          gap: 9,
          alignItems: "flex-start",
        },
        c.locked && { opacity: 0.55 },
      ]}
    >
      <ListIcon icon={c.locked ? "lock" : c.icon} tone={c.tone} />
      <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.ink }}>{c.label}</Text>
      {c.id === "mistakes" ? (
        <Text style={{ fontSize: 10, color: colors.muted }}>{`${c.mistakes ?? 0} ${L.toReview}`}</Text>
      ) : (
        <>
          <Text style={{ fontSize: 10, color: colors.muted }}>{`${c.pct ?? 0}% ${L.complete}`}</Text>
          <SProgress value={c.pct ?? 0} style={{ width: "100%", marginTop: "auto" }} />
        </>
      )}
      {c.recommended ? <Text style={{ fontSize: 9, fontWeight: "700", color: colors.brand }}>{L.recommendedTag}</Text> : null}
    </Pressable>
  );
}
