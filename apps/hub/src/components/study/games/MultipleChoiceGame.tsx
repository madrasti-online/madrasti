import { useState } from "react";
import { toast } from "sonner";
import { FeedbackBanner, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { KidSpeakButton } from "./KidSpeakButton";
import { saveGameAttempt } from "./game-utils";
import type { ChoiceLayout } from "@/lib/lessonThemeMatch";

import { ui } from "@/lib/i18n";
type Choice = { id: string; label: string; correct: boolean };
type Question = {
  id: string;
  question: string;
  choices: Choice[];
  audioUrl?: string;
  audioRequired?: boolean;
  audioOnlyBeforeAnswer?: boolean;
};

const OPTION_LETTERS = ["أ", "ب", "ج", "د", "هـ", "و"];

export function MultipleChoiceGame({
  title,
  questions,
  lessonId,
  activityId,
  lessonVersion,
  layoutVariant = "cards",
}: {
  title: string;
  questions: Question[];
  lessonId: number;
  activityId?: number | null | undefined;
  lessonVersion: number;
  /** cards = large answer tiles; list = compact story-comprehension rows */
  layoutVariant?: ChoiceLayout | undefined;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const q = questions[index];
  if (!q) return null;

  const choose = async (choiceId: string) => {
    if (picked || done) return;
    setPicked(choiceId);
    const choice = q.choices.find((c) => c.id === choiceId);
    const ok = Boolean(choice?.correct);
    const nextScore = score + (ok ? 1 : 0);
    setScore(nextScore);
    if (ok) {
      sound.playCorrect();
      setFeedback("correct");
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    window.setTimeout(async () => {
      const next = index + 1;
      if (next >= questions.length) {
        setDone(true);
        if (ok || nextScore > 0) sound.playWin();
        try {
          await saveGameAttempt({
            lessonId,
            ...(activityId != null ? { activityId } : {}),
            lessonVersion,
            score: nextScore,
            maxScore: questions.length,
            source: "kid-multiple-choice",
            result: { last_correct: ok },
          });
          toast.message(
            nextScore >= questions.length
              ? `${ui("تم حفظ النتيجة", "Score saved")} ${nextScore}/${questions.length}`
              : `${ui("سُجّل في التقرير", "Recorded in your report")} ${nextScore}/${questions.length} — ${ui("يمكنك المتابعة", "you can continue")}`,
          );
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } else {
        setIndex(next);
        setPicked(null);
      }
    }, 850);
  };

  const list = layoutVariant === "list";
  const promptText =
    q.audioOnlyBeforeAnswer && q.audioUrl && !q.audioRequired
      ? ui("استمع ثم أجب", "Listen, then answer")
      : q.question;

  return (
    <div className={`lt-mc-shell kid-game ${list ? "lt-mc-list" : "lt-mc-cards"}`}>
      <header className="lt-mc-head">
        <div className="lt-mc-head-text">
          <p className="lt-mc-eyebrow">{ui("اختيار من متعدد", "Multiple choice")}</p>
          <h2 className="lt-mc-title">{title || ui("اختر الإجابة", "Choose the answer")}</h2>
        </div>
        <div className="lt-mc-progress" aria-live="polite">
          <span>
            {index + 1} / {questions.length}
          </span>
          <span>
            {score} {ui("نقطة", "points")}
          </span>
        </div>
      </header>

      <div className="lt-mc">
        {!done ? (
          <>
            {q.audioUrl ? (
              <KidSpeakButton
                key={`speak-${q.id}-${index}`}
                audioUrl={q.audioUrl}
                label={q.audioRequired ? "استمع للتسجيل" : "استمع للسؤال"}
                hint="اضغط السماعة ثم اختر الإجابة"
              />
            ) : null}
            <div className="lt-mc-prompt" dir="rtl">
              <span className="lt-mc-q-index">
                {ui("السؤال", "Question")} {index + 1}
              </span>
              <p className="lt-mc-q-text">{promptText}</p>
            </div>
            <p className="lt-mc-hint" role="status">
              {q.audioUrl
                ? ui("استمع ثم اضغط على الإجابة الصحيحة", "Listen, then tap the correct answer")
                : ui("اضغط على الإجابة الصحيحة", "Tap the correct answer")}
            </p>
            <div className={list ? "lt-mc-answer-list" : "lt-mc-answer-grid"} role="list">
              {q.choices.map((c, i) => {
                const compact = c.label.replace(/\s+/g, "");
                const isSyllable = !list && compact.length > 0 && compact.length <= 4;
                const state =
                  picked === c.id ? (c.correct ? "right" : "wrong") : picked && c.correct ? "reveal" : "";
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="listitem"
                    className={`lt-mc-answer ${list ? "lt-mc-answer-row" : "lt-mc-answer-card"} ${isSyllable ? "is-syllable" : ""} ${state}`}
                    disabled={Boolean(picked)}
                    onClick={() => void choose(c.id)}
                  >
                    <span className="lt-mc-letter" aria-hidden>
                      {OPTION_LETTERS[i] || String(i + 1)}
                    </span>
                    <span className="lt-mc-label" dir="rtl">
                      {c.label}
                    </span>
                  </button>
                );
              })}
            </div>
            <FeedbackBanner kind={feedback} />
          </>
        ) : (
          <div className="lt-mc-result">
            <div className="lt-mc-result-score">
              {score}/{questions.length}
            </div>
            <p>{ui("أحسنت — انتهى التمرين", "Well done — quiz finished")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
