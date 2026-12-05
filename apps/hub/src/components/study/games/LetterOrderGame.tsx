import { useMemo, useState } from "react";
import { Type } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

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
        toast.success("تم حفظ نتيجة ترتيب الحروف");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
  };

  return (
    <KidGameCard title={title || "رتّب الحروف"} eyebrow="كلمات عربية" icon={<Type />}>
      {instruction ? (
        <aside className="vt-note mb-3" aria-label="ملاحظة">
          <strong>ملاحظة</strong>
          <p>{instruction}</p>
        </aside>
      ) : null}
      <div className="kid-letter-target" aria-label="الكلمة المطلوبة">
        {built.length ? built.map((b) => <span key={b.id}>{b.ch}</span>) : <em>اسحب الحروف هنا</em>}
      </div>
      <div className="kid-letter-pool">
        {pool.map((p) => (
          <button key={p.id} type="button" className="kid-letter-tile" onClick={() => pick(p.id)}>
            {p.ch}
          </button>
        ))}
      </div>
      <div className="kid-actions">
        <button type="button" className="kid-btn ghost" onClick={undo} disabled={!built.length || done}>
          تراجع
        </button>
        <button type="button" className="kid-btn primary" onClick={() => void check()} disabled={built.length !== letters.length || done}>
          تحقق
        </button>
      </div>
      <FeedbackBanner kind={feedback} correctText={`رائع! الكلمة «${word}» صحيحة ⭐`} />
      {done ? <div className="kid-result">أحسنت الترتيب!</div> : null}
    </KidGameCard>
  );
}
