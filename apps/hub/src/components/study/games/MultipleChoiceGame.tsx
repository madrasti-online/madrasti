import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { KidSpeakButton } from "./KidSpeakButton";
import { saveGameAttempt } from "./game-utils";
import { studyApi } from "@/lib/study-api";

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
}: {
  title: string;
  questions: Question[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [serverRight, setServerRight] = useState<Record<string, string[]>>({});
  const q = questions[index];
  if (!q) return null;
  const isRight = (c: Choice) => c.correct || (serverRight[q.id] || []).includes(c.id);

  const choose = async (choiceId: string) => {
    if (picked || done) return;
    setPicked(choiceId);
    const choice = q.choices.find((c) => c.id === choiceId);
    let ok = Boolean(choice?.correct);
    // Student lessons arrive without the answer key, so the server marks the answer.
    if (!q.choices.some((c) => c.correct) && activityId != null) {
      try {
        const res = await studyApi.attempts.checkAnswer(activityId, { question_id: q.id, choice_id: choiceId });
        ok = res.correct;
        setServerRight((m) => ({ ...m, [q.id]: res.correct_choice_ids }));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    }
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
            activityId,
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

  return (
    <KidGameCard title={title || ui("اختر الإجابة", "Choose the answer")} eyebrow={ui("اختيار من متعدد", "Multiple choice")} icon={<CircleHelp />}>
      <div className="kid-progress">
        <span>
          {index + 1} / {questions.length}
        </span>
        <span>{score} {ui("نقطة", "points")}</span>
      </div>
      {!done ? (
        <>
          {q.audioUrl ? (
            <KidSpeakButton
              key={`speak-${q.id}-${index}`}
              audioUrl={q.audioUrl}
              label={q.audioRequired ? ui("استمع للتسجيل", "Listen to the recording") : ui("استمع للسؤال", "Listen to the question")}
              hint={ui("اضغط السماعة ثم اختر الإجابة", "Tap the speaker, then choose the answer")}
            />
          ) : null}
          <div className="kid-prompt-card" dir="rtl">
            <span className="kid-prompt-label">{ui("السؤال", "Question")} {index + 1}</span>
            <span className="kid-prompt-text">{q.audioOnlyBeforeAnswer && q.audioUrl && !q.audioRequired ? ui("استمع ثم أجب", "Listen, then answer") : q.question}</span>
          </div>
          <div className="kid-select-hint is-pick-word" role="status">
            {q.audioUrl ? ui("استمع ثم اضغط على الإجابة الصحيحة", "Listen, then tap the correct answer") : ui("اضغط على الإجابة الصحيحة من القائمة", "Tap the correct answer from the list")}
          </div>
          <div className="kid-choice-grid">
            {q.choices.map((c, i) => {
              const compact = c.label.replace(/\s+/g, "");
              const isSyllable = compact.length > 0 && compact.length <= 4;
              return (
              <button
                key={c.id}
                type="button"
                className={`kid-choice-card ${isSyllable ? "is-syllable" : ""} ${picked === c.id ? (isRight(c) ? "right" : "wrong") : ""}`}
                disabled={Boolean(picked)}
                onClick={() => void choose(c.id)}
              >
                <span className="kid-choice-letter" aria-hidden>
                  {OPTION_LETTERS[i] || String(i + 1)}
                </span>
                <span className="kid-choice-label" dir="rtl">
                  {c.label}
                </span>
              </button>
              );
            })}
          </div>
          <FeedbackBanner kind={feedback} />
        </>
      ) : (
        <div className="kid-result">
          <div className="kid-result-score">
            {score}/{questions.length}
          </div>
          <p>{ui("انتهى الاختبار اللطيف!", "The quiz is finished!")}</p>
        </div>
      )}
    </KidGameCard>
  );
}
