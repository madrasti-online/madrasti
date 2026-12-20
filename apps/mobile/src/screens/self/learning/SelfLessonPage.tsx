/**
 * Self Study · Arabic lesson player — port of the zip's `selfLessonPage()` (+ `selfPlayerNav`,
 * `selfStep`, `selfAnswer`, `completeSelfLesson`, `selfListenLesson`, `selfBookmark`).
 * Three steps: learn (words + listen with highlight) → check question → complete.
 * Audio is external: `playing` / `word` come from the caller, `onListen` starts it.
 */
import React from "react";
import { I18nManager, Image, Text, View } from "react-native";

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
  /** Server page text when the lesson has no word list. Preview leaves this empty. */
  body?: string;
  /** When false, a choice is recorded and the learner can continue. The answer key stays on the server. */
  graded?: boolean;
  /** Progress label. Preview uses the three lesson steps. */
  stepCount?: number;
  stepNow?: number;
  completeNote?: string;
  kpiStars?: string;
  /** Step 0 previous stays enabled after the first server page. Preview keeps it off. */
  canPrev?: boolean;
  imageUri?: string | null;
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
  const steps = p.stepCount || 3;
  const stepNow = p.stepNow || (p.step || 0) + 1;
  const step = p.step || 0;
  const graded = p.graded !== false;
  const c = p.content;
  const l = p.lesson;

  const top = (
    <>
      <PlayerTop
        pct={Math.round((stepNow / steps) * 100)}
        count={`${stepNow}/${steps}`}
        onClose={p.onClose}
        closeLabel={L.closeLesson}
        onBookmark={p.onBookmark}
        bookmarkLabel={L.bookmarkLesson}
      />
      <SEyebrow style={{ textAlign: "right", alignSelf: "stretch" }}>{l.kind === "assessment" ? L.monthlyAssessment : L.lesson}</SEyebrow>
      <SH1 style={{ textAlign: "right", alignSelf: "stretch" }}>{l.title}</SH1>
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
          <SCard pad={false} style={{ paddingVertical: 28, paddingHorizontal: 20, alignItems: "stretch", gap: 20 }}>
            <View style={{ alignItems: "center" }}>
              {p.imageUri ? (
                <Image source={{ uri: p.imageUri }} style={{ width: "100%", height: 180 }} resizeMode="contain" />
              ) : (
                <SelfArt kind={l.art} size={110} />
              )}
            </View>
            {c.words.length ? (
              <ArabicWords words={c.words.map((w) => w[0])} fontSize={32} lineHeight={57.6} active={p.word} />
            ) : null}
            {p.body ? (
              <Text style={{ fontFamily: AR_FONT_BOLD, fontSize: 26, lineHeight: 44, color: colors.ink, textAlign: "right", writingDirection: "rtl" }}>{p.body}</Text>
            ) : null}
            <View style={{ gap: 8, alignItems: "stretch" }}>
              {c.words.map((w, i) => (
                <View key={`${i}-${w[0]}`} style={{ flexDirection: I18nManager.isRTL ? "row" : "row-reverse", alignItems: "center", justifyContent: "flex-start" }}>
                  <Text style={{ fontFamily: AR_FONT_BOLD, fontSize: 18, lineHeight: 26, color: colors.ink, marginStart: 8, textAlign: "right", writingDirection: "rtl" }}>{w[0]}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 17, color: colors.muted, textAlign: "right" }}>{w[1]}</Text>
                </View>
              ))}
            </View>
            <SMuted style={{ textAlign: "right" }}>{c.explain}</SMuted>
            <SBtn variant="soft" full icon="headphones" label={p.playing ? L.playing : L.listen} onPress={p.onListen} />
          </SCard>
        </SSection>
        {nav(Boolean(p.canPrev), true)}
      </View>
    );
  }

  if (step === 1) {
    const a = p.answer;
    const answered = a !== null && a !== undefined;
    const ok = graded ? a === c.answer : answered;
    return (
      <View>
        {top}
        <SSection>
          <SCard>
            <SH2 style={{ textAlign: "right", writingDirection: "rtl" }}>{c.q}</SH2>
            <SelfChoices>
              {c.choices.map((ch, i) => (
                <SelfChoice
                  key={`${i}-${ch}`}
                  text={ch}
                  state={!graded ? (a === i ? "right" : undefined) : a === i ? (ok ? "right" : "wrong") : answered && i === c.answer ? "right" : undefined}
                  onPress={() => p.onAnswer(i)}
                  disabled={graded && answered && ok}
                />
              ))}
            </SelfChoices>
            {graded && answered ? <SelfFeedback right={ok}>{ok ? L.correct : L.wrong}</SelfFeedback> : null}
            {!c.choices.length ? <SMuted style={{ textAlign: "right", marginTop: 12 }}>{c.explain}</SMuted> : null}
          </SCard>
        </SSection>
        {nav(true, c.choices.length ? ok : true)}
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
          <SMuted style={{ textAlign: "center" }}>{p.completeNote || `${L.youLearned} ${n} ${n > 1 ? L.newWords : L.newWord} ${L.earnedStars}`}</SMuted>
          {/* .kpis — 3 equal columns, shrink-wrapped in the centred card */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 22 }}>
            <SelfKpi value={String(n)} label={L.words} style={{ minWidth: 67 }} />
            <SelfKpi value={p.kpiStars || "+5"} label={L.stars} style={{ minWidth: 67 }} />
            <SelfKpi value={`${l.mins}m`} label={L.time} style={{ minWidth: 67 }} />
          </View>
          <SBtn variant="primary" full label={L.finish} onPress={p.onFinish} />
        </SEmptyCard>
      </SSection>
    </View>
  );
}
