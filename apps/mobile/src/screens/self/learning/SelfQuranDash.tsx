/** Self Study · Learn › Quran — port of the zip's `selfQuranDash()` (+ `selfMarkChips`). */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../../components/icons/Icon";
import { arabicAlign } from "../../../i18n/arabicLayout";
import { useTheme } from "../../../theme/ThemeContext";
import {
  AR_FONT_BOLD,
  AyahNo,
  ListBody,
  MarkChips,
  SBtn,
  SCard,
  SEyebrow,
  SListItem,
  SMuted,
  SSection,
  SSectionHead,
  SelectBox,
} from "./parts";
import type { SelfQuranPlan } from "./types";

export type QuranSurahCard = {
  chapter: number;
  name: string;
  nameAr: string;
  ayahs?: number;
  place?: string;
};

export type SelfQuranDashProps = {
  plan: SelfQuranPlan;
  reciters: string[];
  onSetReciter: (r: string) => void;
  onStartQuran: (kind: "new" | "revision" | "older") => void;
  onOpenVerse: (i: number) => void;
  surahs?: QuranSurahCard[];
  selectedChapter?: number;
  onSelectSurah?: (chapter: number) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  currentSurah: "Current Surah",
  target: "Target",
  todaysNewVerses: "Today's new verses",
  ayah: "Ayah",
  and: "&",
  continueMemorisation: "Continue memorisation",
  recentRevision: "Recent revision",
  everyTwoDays: "every 2 days",
  olderRevision: "Older revision",
  olderSub: "Surah Al-Ikhlas · weekly",
  personalPlan: "Personal plan",
  personalPlanSub: "2 new verses a day · 5 days a week",
  reciter: "Reciter",
  verseStatus: "Verse status",
  practised: "Practised",
  selfReported: "Self-reported",
  parentConfirmed: "Parent-confirmed",
  note: "Practice and self-reports are not verified. Only a parent can confirm memorisation.",
  surahs: "Surahs",
  previous: "Previous",
  next: "Next",
  page: "Page",
};

const SURAH_PAGE = 7;

/** `.self-quran-hero` — saffron-soft panel, radius 24, padding 20, inner 1px frame inset 8. */
export function QuranHeroPanel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.saffronSoft, borderRadius: 24 }}>
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: 8, bottom: 8, start: 8, end: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 18 }}
      />
      {children}
    </View>
  );
}

export function SelfQuranDash(p: SelfQuranDashProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const q = p.plan;
  const marksLabels = { practised: L.practised, self: L.selfReported, parent: L.parentConfirmed };
  const surahs = p.surahs || [];
  const [listPage, setListPage] = useState(0);
  const listPages = Math.max(1, Math.ceil(surahs.length / SURAH_PAGE));
  const safeList = Math.min(listPage, listPages - 1);
  const slice = surahs.slice(safeList * SURAH_PAGE, safeList * SURAH_PAGE + SURAH_PAGE);
  return (
    <View>
      {slice.length ? (
        <SSection style={{ marginTop: 0 }}>
          <SSectionHead title={L.surahs} />
          {slice.map((item) => {
            const on = p.selectedChapter === item.chapter;
            return (
              <Pressable
                key={item.chapter}
                onPress={() => p.onSelectSurah?.(item.chapter)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  borderRadius: 22,
                  borderWidth: 1,
                  borderColor: on ? colors.brand : colors.line,
                  backgroundColor: on ? colors.brandSoft : colors.panel,
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                  marginBottom: 10,
                }}
              >
                <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: on ? colors.panel : colors.brandSoft, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="spark" size={18} color={colors.brand} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 16 }}>{item.name}</Text>
                  <Text style={{ color: colors.muted, marginTop: 2, fontSize: 12 }}>
                    {[item.ayahs ? `${item.ayahs}` : "", item.place].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Text style={{ fontFamily: AR_FONT_BOLD, fontSize: 22, color: colors.ink, ...arabicAlign() }}>{item.nameAr}</Text>
              </Pressable>
            );
          })}
          {surahs.length > SURAH_PAGE ? (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <SBtn label={L.previous} disabled={safeList === 0} onPress={() => setListPage(safeList - 1)} />
              <SMuted>{`${L.page} ${safeList + 1} / ${listPages}`}</SMuted>
              <SBtn label={L.next} disabled={safeList >= listPages - 1} onPress={() => setListPage(safeList + 1)} />
            </View>
          ) : null}
        </SSection>
      ) : null}
      <SSection>
        <QuranHeroPanel>
          <SEyebrow style={{ textAlign: "right" }}>{L.currentSurah}</SEyebrow>
          <Text style={{ fontFamily: AR_FONT_BOLD, fontSize: 32, lineHeight: 48, marginVertical: 12, color: colors.ink, ...arabicAlign() }}>
            {q.surahAr}
          </Text>
          <SMuted style={{ textAlign: "right" }}>{`${q.surah} · ${L.target} ${q.target ?? ""}`}</SMuted>
          <View style={{ marginTop: 22, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap" }}>
              <Text style={{ fontSize: 12, lineHeight: 18, color: colors.muted }}>{L.todaysNewVerses}</Text>
              <Text style={{ fontSize: 16, lineHeight: 20, fontWeight: "700", color: colors.ink }}>
                {` ${L.ayah} ${(q.today || []).map((i) => q.verseNumbers?.[i] ?? i + 1).join(` ${L.and} `)}`}
              </Text>
            </View>
            <SBtn variant="primary" icon="play" label={L.continueMemorisation} onPress={() => p.onStartQuran("new")} />
          </View>
        </QuranHeroPanel>
      </SSection>

      <SSection style={{ zIndex: 2 }}>
        <SCard>
          <Pressable onPress={() => p.onStartQuran("revision")} style={{ paddingVertical: 1, paddingHorizontal: 6 }}>
            <SListItem icon="repeat" title={L.recentRevision} sub={[q.recent, L.everyTwoDays].filter(Boolean).join(" · ")} />
          </Pressable>
          <Pressable onPress={() => p.onStartQuran("older")} style={{ paddingVertical: 1, paddingHorizontal: 6 }}>
            <SListItem icon="repeat" tone="violet" title={L.olderRevision} sub={L.olderSub} />
          </Pressable>
          <SListItem icon="target" tone="blue" title={L.personalPlan} sub={L.personalPlanSub} divider />
          <View style={{ marginTop: 22, marginBottom: 12 }}>
            <Text style={{ fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.66, color: colors.muted, marginBottom: 6 }}>
              {L.reciter}
            </Text>
            <SelectBox value={q.reciter} options={p.reciters} onChange={p.onSetReciter} accessibilityLabel={L.reciter} />
          </View>
        </SCard>
      </SSection>

      <SSection>
        <SCard>
          <SSectionHead title={L.verseStatus} />
          {q.marks.map((m, i) => (
            <Pressable key={i} onPress={() => p.onOpenVerse(i)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
              <AyahNo n={q.verseNumbers?.[i] ?? i + 1} />
              <ListBody title={`${L.ayah} ${q.verseNumbers?.[i] ?? i + 1}`}>
                <MarkChips marks={m} labels={marksLabels} />
              </ListBody>
            </Pressable>
          ))}
          <SMuted>{L.note}</SMuted>
        </SCard>
      </SSection>
    </View>
  );
}
