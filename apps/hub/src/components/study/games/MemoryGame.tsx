import { useMemo, useState } from "react";
import { Brain } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

type Card = {
  id: string;
  pairId: string;
  label: string;
  kind: "word" | "image";
  image?: string;
};

export function MemoryGame({
  title,
  cards,
  lessonId,
  activityId,
  lessonVersion,
}: {
  title: string;
  cards: Card[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback(900);
  const deck = useMemo(() => shuffle(cards), [cards]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [matched, setMatched] = useState<string[]>([]);
  const [lock, setLock] = useState(false);
  const [done, setDone] = useState(false);

  const flip = (id: string) => {
    if (lock || matched.includes(id) || flipped.includes(id) || done) return;
    sound.playTap();
    const next = [...flipped, id];
    setFlipped(next);
    if (next.length < 2) return;
    setLock(true);
    const [a, b] = next;
    const ca = deck.find((c) => c.id === a);
    const cb = deck.find((c) => c.id === b);
    window.setTimeout(async () => {
      if (ca && cb && ca.pairId === cb.pairId) {
        sound.playCorrect();
        setFeedback("correct");
        const m = [...matched, a, b];
        setMatched(m);
        if (m.length === deck.length) {
          setDone(true);
          sound.playWin();
          try {
            await saveGameAttempt({
              lessonId,
              activityId,
              lessonVersion,
              score: deck.length / 2,
              maxScore: deck.length / 2,
              source: "kid-memory",
            });
            toast.success("تم حفظ نتيجة الذاكرة");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : String(e));
          }
        }
      } else {
        sound.playWrong();
        setFeedback("wrong");
      }
      setFlipped([]);
      setLock(false);
    }, 650);
  };

  return (
    <KidGameCard title={title || "لعبة الذاكرة"} eyebrow="اقلب البطاقات" icon={<Brain />}>
      <div className="kid-memory-grid">
        {deck.map((c) => {
          const open = flipped.includes(c.id) || matched.includes(c.id);
          return (
            <button
              key={c.id}
              type="button"
              className={`kid-memory-card ${open ? "flipped" : ""} ${matched.includes(c.id) ? "matched" : ""}`}
              onClick={() => flip(c.id)}
            >
              <span className="face back">؟</span>
              <span className="face front">
                {c.kind === "image" && c.image ? (
                  <img src={mediaUrl(c.image) || c.image} alt="" />
                ) : (
                  <em>{c.label}</em>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <FeedbackBanner kind={feedback} />
      {done ? <div className="kid-result">ممتاز! وجدت كل الأزواج ⭐</div> : null}
    </KidGameCard>
  );
}
