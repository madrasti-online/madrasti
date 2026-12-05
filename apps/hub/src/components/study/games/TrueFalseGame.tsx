import { useState } from "react";
import { Check, X, Sparkles, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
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

  const playInstruction = () => {
    const url = mediaUrl(instructionAudioUrl || "") || instructionAudioUrl;
    if (!url) {
      toast.message("لا يوجد صوت تعليمات بعد");
      return;
    }
    void new Audio(url).play().catch(() => toast.error("تعذّر تشغيل التعليمات"));
  };

  return (
    <KidGameCard title={title || "صح أم خطأ"} eyebrow="لعبة تفاعلية" icon={<Sparkles />}>
      {instructionText || instructionAudioUrl ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {instructionText ? <p className="m-0 flex-1">{instructionText}</p> : null}
          {instructionAudioUrl ? (
            <button type="button" className="kid-btn" onClick={playInstruction}>
              <Volume2 size={16} /> استمع للتعليمات
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="kid-progress">
        <span>
          سؤال {Math.min(index + 1, questions.length)} / {questions.length}
        </span>
        <span>النقاط {score}</span>
      </div>
      {!done ? (
        <>
          <div className="kid-prompt-card" dir="rtl">
            <span className="kid-prompt-label">السؤال {index + 1}</span>
            <span className="kid-prompt-text">{q.question}</span>
          </div>
          <div className="kid-select-hint is-pick-word" role="status">
            اضغط صح أو خطأ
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
