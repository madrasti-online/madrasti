/** Self Study · Saved content — exact port of the zip's `selfSaved()` (list + empty state). */
import React from "react";
import { View } from "react-native";

import { SBtn, SCard, SH2, SHead, SListRow, SMuted, SelfArt } from "./parts";

/** A bookmark: `lesson:<id>`, `quran:<verse>`, `quranrecent:<verse>` or `quranolder:<verse>`. */
export type SelfSavedItem = { key: string; kind: "lesson" | "quran" | "quranrecent" | "quranolder"; title: string };

export type SelfSavedProps = {
  items: SelfSavedItem[];
  onBack: () => void;
  /** openSelfLesson(id) / selfOpenSavedQuran(kind, i) */
  onOpen: (item: SelfSavedItem) => void;
  /** sGo('learn') */
  onExplore: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Saved",
  title: "Saved content",
  back: "Back",
  arabicLesson: "Arabic lesson",
  quranVerse: "Quran verse",
  emptyTitle: "Nothing saved yet",
  emptyText: "Bookmark lessons and verses to find them here.",
  explore: "Explore lessons",
};

export function SelfSaved(p: SelfSavedProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      {p.items.length ? (
        /* .card.pad.section — the 22px section margin collapses with the greeting's 16px */
        <SCard style={{ marginTop: 6 }}>
          {p.items.map((it, i) => (
            <SListRow
              key={it.key}
              icon="bookmark"
              tone="blue"
              title={it.title}
              subtitle={it.kind === "lesson" ? L.arabicLesson : L.quranVerse}
              last={i === p.items.length - 1}
              onPress={() => p.onOpen(it)}
            />
          ))}
        </SCard>
      ) : (
        <SCard pad={false} style={{ paddingVertical: 28, paddingHorizontal: 20, alignItems: "center", gap: 14 }}>
          <SelfArt icon="bookmark" big />
          <SH2 style={{ textAlign: "center" }}>{L.emptyTitle}</SH2>
          <SMuted style={{ textAlign: "center" }}>{L.emptyText}</SMuted>
          <SBtn label={L.explore} variant="primary" full onPress={p.onExplore} />
        </SCard>
      )}
    </View>
  );
}
