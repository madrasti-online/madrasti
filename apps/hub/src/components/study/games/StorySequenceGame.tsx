import { useMemo, useState } from "react";
import { Images } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Card = { id: string; text: string; image?: string; order: number };

export function StorySequenceGame({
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
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [order, setOrder] = useState(() => shuffle(cards.map((c) => c.id)));
  const [done, setDone] = useState(false);
  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards]);

  const move = (id: string, dir: -1 | 1) => {
    if (done) return;
    sound.playTap();
    setOrder((prev) => {
      const i = prev.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  const check = async () => {
    if (done) return;
    const correct = order.every((id, i) => byId[id]?.order === i);
    if (correct) {
      sound.playCorrect();
      sound.playWin();
      setFeedback("correct");
      setDone(true);
      try {
        await saveGameAttempt({
          lessonId,
          activityId,
          lessonVersion,
          score: cards.length,
          maxScore: cards.length,
          source: "kid-story-sequence",
          result: { order },
        });
        toast.success(ui("تم حفظ ترتيب القصة", "Story order saved"));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
  };

  return (
    <KidGameCard title={title || ui("رتّب أحداث القصة", "Put the story in order")} eyebrow={ui("تسلسل القصة", "Story sequence")} icon={<Images />}>
      <div className="kid-sequence">
        {order.map((id, idx) => {
          const c = byId[id];
          if (!c) return null;
          return (
            <div key={id} className="kid-seq-card">
              <div className="kid-seq-media">
                {c.image ? (
                  <img src={mediaUrl(c.image) || c.image} alt="" />
                ) : (
                  <span className="kid-seq-num">{idx + 1}</span>
                )}
              </div>
              <p>{c.text}</p>
              <div className="kid-seq-moves">
                <button type="button" onClick={() => move(id, -1)} disabled={done || idx === 0}>
                  ↑
                </button>
                <button type="button" onClick={() => move(id, 1)} disabled={done || idx === order.length - 1}>
                  ↓
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="kid-actions">
        <button type="button" className="kid-btn primary" onClick={() => void check()} disabled={done}>
          {ui("تحقق من الترتيب", "Check the order")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} />
      {done ? <div className="kid-result">{ui("قصة مرتبة بشكل جميل ⭐", "A beautifully ordered story ⭐")}</div> : null}
    </KidGameCard>
  );
}
