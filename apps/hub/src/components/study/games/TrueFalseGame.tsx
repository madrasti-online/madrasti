import { useState } from "react";
import { Check, X, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt } from "./game-utils";

import { ui } from "@/lib/i18n";
type Q = {
  question: string;
  correct: boolean;
  feedback?: { correct?: string; incorrect?: string };
};

export function TrueFalseGame({
  title,
  questions,
  lessonId,
  activityId,
  lessonVersion,
  instructionAudioUrl,
  instructionText,
}: {
  title: string;
  questions: Q[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
  instructionAudioUrl?: string;
  instructionText?: string;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [picked, setPicked] = useState<boolean | null>(null);

  const q = questions[index];
  if (!q) return null;

  const choose = async (val: boolean) => {
    if (picked !== null || done) return;
    setPicked(val);
    const ok = val === q.correct;
    const nextScore = score + (ok ? 1 : 0);
    if (ok) {
      sound.playCorrect();
      setFeedback("correct");
      setScore(nextScore);
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    window.setTimeout(async () => {
      const next = index + 1;
      if (next >= questions.length) {
        setDone(true);
        sound.playWin();
        try {
          await saveGameAttempt({
            lessonId,
            activityId,
            lessonVersion,
            score: nextScore,
            maxScore: questions.length,
            source: "kid-true-false",
            result: { total: questions.length },
          });
          toast.success(`${ui("تم حفظ النتيجة", "Score saved")} ${nextScore}/${questions.length}`);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } else {
        setIndex(next);
        setPicked(null);
      }
    }, 900);
  };

  const playInstruction = () => {
    const url = mediaUrl(instructionAudioUrl || "") || instructionAudioUrl;
    if (!url) {
      toast.message(ui("لا يوجد صوت تعليمات بعد", "No instruction audio yet"));
      return;
    }
    void new Audio(url).play().catch(() => toast.error(ui("تعذّر تشغيل التعليمات", "Could not play the instructions")));
  };

  return (
    <KidGameCard title={title || ui("صح أم خطأ", "True or false")} eyebrow={ui("لعبة تفاعلية", "Interactive game")} icon={<Sparkles />}>
      {instructionText || instructionAudioUrl ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {instructionText ? <p className="m-0 flex-1">{instructionText}</p> : null}
          {instructionAudioUrl ? (
            <button type="button" className="kid-btn" onClick={playInstruction}>
              <Volume2 size={16} /> {ui("استمع للتعليمات", "Listen to the instructions")}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="kid-progress">
        <span>
          {ui("سؤال", "Question")} {Math.min(index + 1, questions.length)} / {questions.length}
        </span>
        <span>{ui("النقاط", "Points")} {score}</span>
      </div>
      {!done ? (
        <>
          <div className="kid-prompt-card" dir="rtl">
            <span className="kid-prompt-label">{ui("السؤال", "Question")} {index + 1}</span>
            <span className="kid-prompt-text">{q.question}</span>
          </div>
          <div className="kid-select-hint is-pick-word" role="status">
            {ui("اضغط صح أو خطأ", "Tap True or False")}
          </div>
          <div className="kid-tf-row">
            <button
              type="button"
              className={`kid-tf-btn yes ${picked === true ? "picked" : ""} ${picked !== null && q.correct === true ? "right" : ""} ${picked === true && !q.correct ? "wrong" : ""}`}
              onClick={() => void choose(true)}
              disabled={picked !== null}
            >
              <span className="kid-tf-icon">
                <Check size={42} strokeWidth={3} />
              </span>
              {ui("صح", "True")}
            </button>
            <button
              type="button"
              className={`kid-tf-btn no ${picked === false ? "picked" : ""} ${picked !== null && q.correct === false ? "right" : ""} ${picked === false && q.correct ? "wrong" : ""}`}
              onClick={() => void choose(false)}
              disabled={picked !== null}
            >
              <span className="kid-tf-icon">
                <X size={42} strokeWidth={3} />
              </span>
              {ui("خطأ", "False")}
            </button>
          </div>
          <FeedbackBanner
            kind={feedback}
            correctText={q.feedback?.correct || ui("أحسنت! ⭐", "Well done! ⭐")}
            wrongText={q.feedback?.incorrect || ui("لا بأس، جرّب السؤال التالي!", "No problem — try the next question!")}
          />
        </>
      ) : (
        <div className="kid-result">
          <div className="kid-result-score">
            {score}/{questions.length}
          </div>
          <p>{ui("انتهت اللعبة — أحسنت على المحاولة!", "Game over — well done for trying!")}</p>
        </div>
      )}
    </KidGameCard>
  );
}
