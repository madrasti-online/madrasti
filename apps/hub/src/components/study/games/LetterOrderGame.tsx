import { useMemo, useState } from "react";
import { Type } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
export function LetterOrderGame({
  title,
  word,
  letters,
  lessonId,
  activityId,
  lessonVersion,
  instruction,
}: {
  title: string;
  word: string;
  letters: string[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
  instruction?: string;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const poolInit = useMemo(() => shuffle(letters.map((ch, i) => ({ id: `${ch}-${i}`, ch }))), [letters]);
  const [pool, setPool] = useState(poolInit);
  const [built, setBuilt] = useState<{ id: string; ch: string }[]>([]);
  const [done, setDone] = useState(false);

  const current = built.map((b) => b.ch).join("");

  const pick = (id: string) => {
    if (done) return;
    const item = pool.find((p) => p.id === id);
    if (!item) return;
    sound.playTap();
    setPool((p) => p.filter((x) => x.id !== id));
    setBuilt((b) => [...b, item]);
  };

  const undo = () => {
    if (done || !built.length) return;
    const last = built[built.length - 1];
    setBuilt((b) => b.slice(0, -1));
    setPool((p) => [...p, last]);
  };

  const check = async () => {
    if (done) return;
    if (current === word) {
      sound.playCorrect();
      sound.playWin();
      setFeedback("correct");
      setDone(true);
      try {
        await saveGameAttempt({
          lessonId,
          activityId,
          lessonVersion,
          score: 1,
          maxScore: 1,
          source: "kid-letter-order",
          result: { word },
        });
        toast.success(ui("تم حفظ نتيجة ترتيب الحروف", "Letter order result saved"));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
  };

  return (
    <KidGameCard title={title || ui("رتّب الحروف", "Put the letters in order")} eyebrow={ui("كلمات عربية", "Arabic words")} icon={<Type />}>
      {instruction ? (
        <aside className="vt-note mb-3" aria-label={ui("ملاحظة", "Note")}>
          <strong>{ui("ملاحظة", "Note")}</strong>
          <p>{instruction}</p>
        </aside>
      ) : null}
      <div className="kid-order-slots" dir="rtl" aria-label={ui("الكلمة المطلوبة", "Target word")}>
        {letters.map((_, i) => {
          const item = built[i];
          return (
            <div key={`slot-${i}`} className={`kid-order-slot is-letter ${item ? "filled" : ""}`}>
              {item ? item.ch : i + 1}
            </div>
          );
        })}
      </div>
      <div className="kid-letter-pool kid-order-pool" dir="rtl">
        {pool.map((p) => (
          <button key={p.id} type="button" className="kid-letter-tile" onClick={() => pick(p.id)} disabled={done}>
            {p.ch}
          </button>
        ))}
      </div>
      <div className="kid-actions">
        <button type="button" className="kid-btn ghost" onClick={undo} disabled={!built.length || done}>
          {ui("تراجع", "Undo")}
        </button>
        <button type="button" className="kid-btn primary" onClick={() => void check()} disabled={built.length !== letters.length || done}>
          {ui("تحقق", "Check")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} correctText={`${ui("رائع! الكلمة", "Great! The word")} «${word}» ${ui("صحيحة", "is correct")} ⭐`} />
      {done ? <div className="kid-result">{ui("أحسنت الترتيب!", "Well ordered!")}</div> : null}
    </KidGameCard>
  );
}
