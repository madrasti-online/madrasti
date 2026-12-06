import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Pair = { id: string; left: string; right: string; image?: string };

export function MatchingGame({
  title,
  pairs,
  lessonId,
  activityId,
  lessonVersion,
}: {
  title: string;
  pairs: Pair[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const rights = useMemo(() => shuffle(pairs.map((p) => ({ id: p.id, label: p.right, image: p.image }))), [pairs]);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  const onPickRight = async (rightId: string) => {
    if (!selectedLeft || matched.includes(rightId) || done) return;
    sound.playTap();
    const ok = selectedLeft === rightId;
    if (ok) {
      sound.playCorrect();
      setFeedback("correct");
      const next = [...matched, rightId];
      setMatched(next);
      setSelectedLeft(null);
      if (next.length === pairs.length) {
        setDone(true);
        sound.playWin();
        try {
          await saveGameAttempt({
            lessonId,
            activityId,
            lessonVersion,
            score: pairs.length,
            maxScore: pairs.length,
            source: "kid-matching",
          });
          toast.success(ui("تم حفظ نتيجة المطابقة", "Matching result saved"));
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
      setSelectedLeft(null);
    }
  };

  return (
    <KidGameCard title={title || ui("طابق الكلمات", "Match the words")} eyebrow={ui("مطابقة", "Matching")} icon={<Layers />}>
      {!done ? (
        <div
          className={`kid-select-hint kid-match-hint ${selectedLeft ? "is-pick-bin" : "is-pick-word"}`}
          role="status"
        >
          {selectedLeft
            ? ui("٢) الآن اختر ما يناسبها من العمود الآخر", "2) Now pick its match from the other column")
            : ui("١) اضغط على بطاقة من العمود الأول", "1) Tap a card from the first column")}
        </div>
      ) : null}
      <div className="kid-match-grid kid-match-compact">
        <div className="kid-match-col">
          {pairs.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`kid-match-card left ${selectedLeft === p.id ? "selected" : ""} ${matched.includes(p.id) ? "matched" : ""}`}
              disabled={matched.includes(p.id) || done}
              onClick={() => {
                sound.playTap();
                setSelectedLeft(p.id);
              }}
            >
              {p.left}
            </button>
          ))}
        </div>
        <div className="kid-match-col">
          {rights.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`kid-match-card right ${matched.includes(r.id) ? "matched" : ""} ${!selectedLeft && !matched.includes(r.id) ? "waiting" : ""}`}
              disabled={matched.includes(r.id) || done || !selectedLeft}
              onClick={() => void onPickRight(r.id)}
            >
              {r.image ? <img src={mediaUrl(r.image) || r.image} alt="" /> : null}
              <span>{r.label}</span>
            </button>
          ))}
        </div>
      </div>
      <FeedbackBanner kind={feedback} />
      {done ? <div className="kid-result">{ui("أحسنت! طابقت كل البطاقات ⭐", "Well done! You matched every card ⭐")}</div> : null}
    </KidGameCard>
  );
}
