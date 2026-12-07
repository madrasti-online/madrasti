/**
 * Self Study · Arabic lesson player — port of the zip's `selfLessonPage()` (+ `selfPlayerNav`,
 * `selfStep`, `selfAnswer`, `completeSelfLesson`, `selfListenLesson`, `selfBookmark`).
 * Three steps: learn (words + listen with highlight) → check question → complete.
 * Audio is external: `playing` / `word` come from the caller, `onListen` starts it.
 */
import React from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../../theme/ThemeContext";
import {
  AR_FONT_BOLD,
  ArabicWords,
  PlayerNav,
  PlayerTop,
  SBtn,
  SCard,
  SEmptyCard,
  SEyebrow,
  SH1,
  SH2,
  SMuted,
  SSection,
  SelfArt,
  SelfChoice,
  SelfChoices,
  SelfFeedback,
  SelfKpi,
} from "./parts";
import type { SelfLesson, SelfLessonContent } from "./types";

export type SelfLessonPageProps = {
  lesson: Pick<SelfLesson, "id" | "title" | "kind" | "art" | "mins">;
  content: SelfLessonContent;
  /** 0 = learn, 1 = question, 2 = complete. */
  step: number;
  /** Chosen answer index on step 1 (null = none yet). */
  answer: number | null;
  /** Listen-with-highlight state. */
  playing: boolean;
  /** Index of the highlighted word (-1 = none). */
  word: number;
  onClose: () => void;
  onBookmark: () => void;
  onListen: () => void;
  onStep: (delta: -1 | 1) => void;
  onAnswer: (i: number) => void;
  onFinish: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  closeLesson: "Close lesson",
  bookmarkLesson: "Bookmark lesson",
  lesson: "Lesson",
  monthlyAssessment: "Monthly assessment",
  listen: "Listen with highlight",
  playing: "Playing…",
  previous: "Previous",
  next: "Next",
  correct: "✓ Excellent! That is correct.",
  wrong: "Not quite — listen again and try once more.",
  complete: "Lesson complete!",
  youLearned: "You learned",
  newWord: "new word",
  newWords: "new words",
  earnedStars: "and earned 5 stars.",
  words: "Words",
  stars: "Stars",
  time: "Time",
  finish: "Finish lesson",
};

export function SelfLessonPage(p: SelfLessonPageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const steps = 3;
  const step = p.step || 0;
  const c = p.content;
  const l = p.lesson;

  const top = (
    <>
      <PlayerTop
        pct={Math.round(((step + 1) / steps) * 100)}
        count={`${step + 1}/${steps}`}
        onClose={p.onClose}
        closeLabel={L.closeLesson}
        onBookmark={p.onBookmark}
        bookmarkLabel={L.bookmarkLesson}
      />
      <SEyebrow>{l.kind === "assessment" ? L.monthlyAssessment : L.lesson}</SEyebrow>
      <SH1>{l.title}</SH1>
    </>
  );

  const nav = (prev: boolean, canNext: boolean) => (
    <PlayerNav>
      <SBtn icon="prev" label={L.previous} disabled={!prev} onPress={() => p.onStep(-1)} style={{ flex: 1, minWidth: 0 }} />
      <SBtn variant="primary" iconAfter="next" label={L.next} disabled={!canNext} onPress={() => p.onStep(1)} style={{ flex: 1, minWidth: 0 }} />
    </PlayerNav>
  );

  if (step === 0) {
    return (
      <View>
        {top}
        <SSection>
          <SCard pad={false} style={{ paddingVertical: 28, paddingHorizontal: 20, alignItems: "center", gap: 20 }}>
            <SelfArt kind={l.art} size={110} />
            <ArabicWords words={c.words.map((w) => w[0])} fontSize={32} lineHeight={57.6} active={p.word} />
            <View style={{ gap: 8, alignItems: "center" }}>
              {c.words.map((w) => (
                <View key={w[0]} style={{ flexDirection: "row", alignItems: "center" }}>
                  <Text style={{ fontFamily: AR_FONT_BOLD, fontSize: 18, lineHeight: 26, color: colors.ink, marginEnd: 8 }}>{w[0]}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 17, color: colors.muted }}>{w[1]}</Text>
                </View>
              ))}
            </View>
            <SMuted style={{ textAlign: "center" }}>{c.explain}</SMuted>
            <SBtn variant="soft" full icon="headphones" label={p.playing ? L.playing : L.listen} onPress={p.onListen} />
          </SCard>
        </SSection>
        {nav(false, true)}
      </View>
    );
  }

  if (step === 1) {
    const a = p.answer;
    const answered = a !== null && a !== undefined;
    const ok = a === c.answer;
    return (
      <View>
        {top}
        <SSection>
          <SCard>
            <SH2>{c.q}</SH2>
            <SelfChoices>
              {c.choices.map((ch, i) => (
                <SelfChoice
                  key={`${i}-${ch}`}
                  text={ch}
                  state={a === i ? (ok ? "right" : "wrong") : answered && i === c.answer ? "right" : undefined}
                  onPress={() => p.onAnswer(i)}
                  disabled={answered && ok}
                />
              ))}
            </SelfChoices>
            {answered ? <SelfFeedback right={ok}>{ok ? L.correct : L.wrong}</SelfFeedback> : null}
          </SCard>
        </SSection>
        {nav(true, ok)}
      </View>
    );
  }

  const n = c.words.length;
  return (
    <View>
      {top}
      <SSection>
        <SEmptyCard>
          <SelfArt kind="star" />
          <SH2 style={{ textAlign: "center" }}>{L.complete}</SH2>
          <SMuted style={{ textAlign: "center" }}>{`${L.youLearned} ${n} ${n > 1 ? L.newWords : L.newWord} ${L.earnedStars}`}</SMuted>
          {/* .kpis — 3 equal columns, shrink-wrapped in the centred card */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 22 }}>
            <SelfKpi value={String(n)} label={L.words} style={{ minWidth: 67 }} />
            <SelfKpi value="+5" label={L.stars} style={{ minWidth: 67 }} />
            <SelfKpi value={`${l.mins}m`} label={L.time} style={{ minWidth: 67 }} />
          </View>
          <SBtn variant="primary" full label={L.finish} onPress={p.onFinish} />
        </SEmptyCard>
      </SSection>
    </View>
  );
}
