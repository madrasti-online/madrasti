import { useState } from "react";
import { Check, X, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt } from "./game-utils";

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
}: {
  title: string;
  questions: Q[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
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
          toast.success(`تم حفظ النتيجة ${nextScore}/${questions.length}`);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } else {
        setIndex(next);
        setPicked(null);
      }
    }, 900);
  };

  return (
    <KidGameCard title={title || "صح أم خطأ"} eyebrow="لعبة تفاعلية" icon={<Sparkles />}>
      <div className="kid-progress">
        <span>
          سؤال {Math.min(index + 1, questions.length)} / {questions.length}
        </span>
        <span>النقاط {score}</span>
      </div>
      {!done ? (
        <>
          <div className="kid-prompt-card">{q.question}</div>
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
              صح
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
              خطأ
            </button>
          </div>
          <FeedbackBanner
            kind={feedback}
            correctText={q.feedback?.correct || "أحسنت! ⭐"}
            wrongText={q.feedback?.incorrect || "لا بأس، جرّب السؤال التالي!"}
          />
        </>
      ) : (
        <div className="kid-result">
          <div className="kid-result-score">
            {score}/{questions.length}
          </div>
          <p>انتهت اللعبة — أحسنت على المحاولة!</p>
        </div>
      )}
    </KidGameCard>
  );
}
