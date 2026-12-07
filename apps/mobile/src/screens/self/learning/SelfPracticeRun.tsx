/**
 * Self Study · practice run — port of the zip's `selfPracticeRun()` (+ `selfPracticeQuestion`,
 * `finishPractice`). Either one question or, for "Review previous mistakes", the mistakes list.
 */
import React from "react";
import { View } from "react-native";

import {
  PlayerTop,
  SBtn,
  SCard,
  SEmptyCard,
  SEyebrow,
  SH1,
  SH2,
  SListItem,
  SMuted,
  SSection,
  SelfArt,
  SelfChoice,
  SelfChoices,
  SelfFeedback,
} from "./parts";
import type { SelfMistake, SelfPracticeQuestion } from "./types";

export type SelfPracticeRunProps = {
  /** Category title ("Vocabulary"). */
  title: string;
  /** "mistakes" shows the mistakes list instead of a question. */
  mode: "question" | "mistakes";
  question?: SelfPracticeQuestion;
  answer: number | null;
  mistakes?: SelfMistake[];
  onClose: () => void;
  onAnswer: (i: number) => void;
  onFinish: () => void;
  onRetryLesson: (lessonId: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  closePractice: "Close practice",
  eyebrow: "Practice",
  correctAnswer: "Correct answer:",
  retry: "Retry",
  noMistakes: "No mistakes to review",
  noMistakesSub: "Great work — wrong answers from lessons will appear here.",
  backToPractice: "Back to practice",
  correct: "✓ Correct!",
  tryAgain: "Try again.",
  finish: "Finish practice",
};

export function SelfPracticeRun(p: SelfPracticeRunProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const top = (
    <>
      <PlayerTop pct={50} onClose={p.onClose} closeLabel={L.closePractice} />
      <SEyebrow>{L.eyebrow}</SEyebrow>
      <SH1>{p.title}</SH1>
    </>
  );

  if (p.mode === "mistakes") {
    const list = p.mistakes || [];
    return (
      <View>
        {top}
        <SSection>
          {list.length ? (
            <SCard>
              {list.map((m, i) => (
                <SListItem
                  key={`${m.lesson}-${i}`}
                  icon="repeat"
                  tone="rose"
                  title={m.q}
                  sub={`${L.correctAnswer} ${m.answer}`}
                  right={<SBtn label={L.retry} onPress={() => p.onRetryLesson(m.lesson)} />}
                  divider={i < list.length - 1}
                />
              ))}
            </SCard>
          ) : (
            <SEmptyCard>
              <SelfArt icon="check" size={84} />
              <SH2 style={{ textAlign: "center" }}>{L.noMistakes}</SH2>
              <SMuted style={{ textAlign: "center" }}>{L.noMistakesSub}</SMuted>
              <SBtn variant="primary" full label={L.backToPractice} onPress={p.onClose} />
            </SEmptyCard>
          )}
        </SSection>
      </View>
    );
  }

  const q = p.question!;
  const a = p.answer;
  const ok = a === q.answer;
  return (
    <View>
      {top}
      <SSection>
        <SCard>
          <SH2>{q.q}</SH2>
          <SelfChoices>
            {q.choices.map((ch, i) => (
              <SelfChoice key={`${i}-${ch}`} text={ch} state={a === i ? (ok ? "right" : "wrong") : undefined} onPress={() => p.onAnswer(i)} />
            ))}
          </SelfChoices>
          {a === null || a === undefined ? null : <SelfFeedback right={ok}>{ok ? L.correct : L.tryAgain}</SelfFeedback>}
        </SCard>
      </SSection>
      {/* `.btn.section`: the m-rise animation (fill both) keeps opacity 1, so the disabled button never dims. */}
      <SBtn variant="primary" full label={L.finish} disabled={!ok} onPress={p.onFinish} style={{ opacity: 1 }} />
    </View>
  );
}
