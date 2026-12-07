/**
 * Self Study · Free placement assessment — exact port of the zip's `selfPlacement()` with
 * selfPlacementQuestions(), selfStartPlacement(), selfPlaceAnswer() and selfPlaceTest().
 * Profile questions come first, then the test chosen by the "Learn" answer, then the result.
 * Focus-mode page in the zip (no header / bottom nav).
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { useTheme } from "../../../theme/ThemeContext";
import { fmt, SBtn, SCard, SEyebrow, SH1, SH2, SHero, SListRow, SMuted, SPlayerTop } from "./parts";

/** PLACE_Q row: [key, question, options]. */
export type PlaceQuestion = { key: string; q: string; options: string[] };
/** PLACE_TEST / PLACE_QURAN_TEST item: question, choices, index of the right answer. */
export type PlaceTestItem = { q: string; c: string[]; a: number };
export type PlacementState = { step: number; answers: Record<string, string>; score: number };
export type PlacementResult = { level: string; score: number; total: number; answers: Record<string, string> };

/** selfPlacementQuestions(): Quran → Quran test; Both → Arabic + first two Quran; else Arabic. */
export function placementQuestions(answers: Record<string, string>, arabic: PlaceTestItem[], quran: PlaceTestItem[]): PlaceTestItem[] {
  return answers.Learn === "Quran" ? quran : answers.Learn === "Both" ? arabic.concat(quran.slice(0, 2)) : arabic;
}

/** selfStartPlacement() / go('placement') from the account menu: a fresh run. */
export const freshPlacement = (): PlacementState => ({ step: 0, answers: {}, score: 0 });

export type SelfPlacementProps = {
  profile: PlaceQuestion[];
  arabicTest: PlaceTestItem[];
  quranTest: PlaceTestItem[];
  /** Resume an existing run (state.placeStep / placeAnswers / placeScore). */
  initial?: PlacementState;
  /** sGo(state.placeFrom || 'account') */
  onClose: () => void;
  /** showToast('Audio plays here in the full version') */
  onListen: () => void;
  /** sGo('registration') */
  onRegister: (result: PlacementResult) => void;
  /** sGo('subscription') */
  onSeePlans: () => void;
  /** Display text for an option value (values stay the zip's English for the logic). */
  optionLabel?: (value: string) => string;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  close: "Close placement",
  eyebrow: "Free placement assessment",
  back: "Back",
  listen: "Listen",
  result: "Your result",
  recommended: "Recommended starting level",
  shortSurahs: "Short Surahs",
  correct: "{score}/{total} questions correct · {learn}",
  arabic: "Arabic",
  strengths: "Strengths",
  keepTrying: "Keep trying — every skill can improve",
  letterRecognition: "Letter recognition",
  vocabulary: ", vocabulary",
  toImprove: "To improve",
  toImproveSub: "Reading words · writing",
  approach: "Approach",
  approachSub: "Short, audio-led lessons with daily revision",
  schedule: "Suggested schedule",
  scheduleDefault: "5 days · 15 min",
  register: "Register to save results",
  seePlans: "See plans",
  demo: "Preview result — not a verified assessment.",
};

function Choice({ label, picked, onPress }: { label: string; picked?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={{
        minHeight: 64,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: picked ? colors.select : colors.panel,
        borderRadius: 18,
        padding: 12,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 18, textAlign: "center", color: picked ? colors.onSelect : colors.ink }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function SelfPlacement(p: SelfPlacementProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const tr = p.optionLabel ?? ((v: string) => v);
  const [st, setSt] = useState<PlacementState>(p.initial ?? freshPlacement());
  const s = st.step;
  const n = p.profile.length;
  const questions = placementQuestions(st.answers, p.arabicTest, p.quranTest);
  const t = questions.length;
  const total = n + t;

  const top = (
    <>
      <SPlayerTop
        pct={Math.round((Math.min(s, total) / total) * 100)}
        count={`${Math.min(s + 1, total)}/${total}`}
        onClose={p.onClose}
        closeLabel={L.close}
      />
      <SEyebrow>{L.eyebrow}</SEyebrow>
    </>
  );

  /** selfPlaceAnswer(k, v) */
  const answer = (k: string, v: string) => {
    const q = p.profile[st.step];
    if (!q || q.key !== k || !q.options.includes(v)) return;
    setSt({ ...st, answers: { ...st.answers, [k]: v }, step: st.step + 1 });
  };
  /** selfPlaceTest(i) */
  const test = (i: number) => {
    const idx = st.step - n;
    const item = questions[idx];
    if (!item) return;
    const base = idx === 0 ? 0 : st.score;
    setSt({ ...st, score: base + (i === item.a ? 1 : 0), step: st.step + 1 });
  };

  if (s < n) {
    const q = p.profile[s]!;
    return (
      <View>
        {top}
        <SH1>{q.q}</SH1>
        <View style={{ gap: 12, marginVertical: 22 }}>
          {q.options.map((o) => (
            <Choice key={o} label={tr(o)} picked={st.answers[q.key] === o} onPress={() => answer(q.key, o)} />
          ))}
        </View>
        {s ? <SBtn label={L.back} icon="prev" full onPress={() => setSt({ ...st, step: st.step - 1 })} /> : null}
      </View>
    );
  }

  if (s < total) {
    const item = questions[s - n]!;
    return (
      <View>
        {top}
        <SH1>{item.q}</SH1>
        <Section style={{ alignItems: "flex-start" }}>
          <SBtn label={L.listen} icon="headphones" variant="soft" onPress={p.onListen} />
        </Section>
        <View style={{ gap: 12, marginVertical: 22 }}>
          {item.c.map((o, i) => (
            <Choice key={o} label={tr(o)} onPress={() => test(i)} />
          ))}
        </View>
      </View>
    );
  }

  const level = st.answers.Learn === "Quran" ? L.shortSurahs : st.score >= 3 ? "A2" : st.score >= 1 ? "A1" : "Pre-A1";
  return (
    <View>
      {top}
      <SH1>{L.result}</SH1>
      <Section>
        <ResultHero level={level} sub={fmt(L.correct, { score: st.score, total: t, learn: st.answers.Learn ? tr(st.answers.Learn) : L.arabic })} eyebrow={L.recommended} />
      </Section>
      <Section>
        <SCard>
          <SListRow
            icon="check"
            title={L.strengths}
            subtitle={st.score === 0 ? L.keepTrying : L.letterRecognition + (st.score > 1 ? L.vocabulary : "")}
          />
          <SListRow icon="target" tone="amber" title={L.toImprove} subtitle={L.toImproveSub} />
          <SListRow icon="spark" tone="blue" title={L.approach} subtitle={L.approachSub} />
          <SListRow icon="cal" tone="violet" title={L.schedule} subtitle={st.answers.Schedule ? tr(st.answers.Schedule) : L.scheduleDefault} last />
        </SCard>
      </Section>
      <SBtn label={L.register} variant="primary" full onPress={() => p.onRegister({ level, score: st.score, total: t, answers: st.answers })} />
      <Section>
        <SBtn label={L.seePlans} full onPress={p.onSeePlans} />
      </Section>
      <SMuted demo>{L.demo}</SMuted>
    </View>
  );
}

function ResultHero({ eyebrow, level, sub }: { eyebrow: string; level: string; sub: string }) {
  const { colors } = useTheme();
  return (
    <SHero>
      <SEyebrow color={colors.saffron}>{eyebrow}</SEyebrow>
      <SH2 color={colors.onBrand}>{level}</SH2>
      <SMuted style={{ color: "rgba(255,255,255,0.78)" }}>{sub}</SMuted>
    </SHero>
  );
}
