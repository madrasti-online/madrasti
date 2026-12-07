import { useMemo, useState } from "react";
import { Images } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Card = { id: string; text: string; image?: string; order: number };

const STEP_AR = ["١", "٢", "٣", "٤", "٥", "٦"];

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
  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards]);
  const poolInit = useMemo(() => shuffle(cards.map((c) => c.id)), [cards]);
  const [pool, setPool] = useState<string[]>(poolInit);
  const [slots, setSlots] = useState<(string | null)[]>(() => cards.map(() => null));
  const [done, setDone] = useState(false);

  const filled = slots.filter(Boolean).length;
  const nextEmpty = slots.findIndex((s) => !s);
  const stepHint =
    done
      ? ui("أحسنت — راجع الترتيب", "Well done — check the order")
      : nextEmpty === 0
        ? ui("١) اضغط أول حدث من الصندوق الأصفر", "1) Tap the first event from the yellow box")
        : nextEmpty > 0
          ? `${nextEmpty + 1}) ${ui("اضغط الحدث التالي", "Tap the next event")}`
          : ui("اضغط «تحقق» للتأكيد", "Press “Check” to confirm");

  const pick = (id: string) => {
    if (done || nextEmpty < 0) return;
    if (!pool.includes(id)) return;
    sound.playTap();
    setPool((p) => p.filter((x) => x !== id));
    setSlots((s) => {
      const next = [...s];
      next[nextEmpty] = id;
      return next;
    });
  };

  const undoLast = () => {
    if (done) return;
    let last = -1;
    for (let i = slots.length - 1; i >= 0; i -= 1) {
      if (slots[i]) {
        last = i;
        break;
      }
    }
    if (last < 0) return;
    const id = slots[last];
    if (!id) return;
    sound.playTap();
    setSlots((s) => {
      const next = [...s];
      next[last] = null;
      return next;
    });
    setPool((p) => [...p, id]);
  };

  const check = async () => {
    if (done || slots.some((s) => !s)) return;
    const order = slots as string[];
    const correctCount = order.reduce((n, id, i) => n + (byId[id]?.order === i ? 1 : 0), 0);
    const ok = correctCount === cards.length;
    if (ok) {
      sound.playCorrect();
      sound.playWin();
      setFeedback("correct");
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    setDone(true);
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: correctCount,
        maxScore: cards.length,
        source: "kid-story-sequence",
        result: { order, correct: ok },
      });
      toast.message(
        ok
          ? ui("تم حفظ ترتيب القصة", "Story order saved")
          : `${ui("سُجّل في التقرير", "Recorded in your report")} ${correctCount}/${cards.length} — ${ui("يمكنك المتابعة", "you can continue")}`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KidGameCard title={title || ui("رتّب أحداث القصة", "Put the story in order")} eyebrow={ui("تسلسل القصة", "Story sequence")} icon={<Images />}>
      <div className={`kid-select-hint ${filled < cards.length ? "is-pick-word" : "is-pick-bin"}`} role="status">
        {stepHint}
      </div>

      <div className="kid-seq-slots" aria-label={ui("ترتيب الأحداث", "Order of events")}>
        {slots.map((id, idx) => {
          const c = id ? byId[id] : null;
          const active = !done && idx === nextEmpty;
          return (
            <div key={`slot-${idx}`} className={`kid-seq-slot ${c ? "filled" : ""} ${active ? "awaiting" : ""}`}>
              <div className="kid-seq-slot-badge" aria-hidden>
                {STEP_AR[idx] || idx + 1}
              </div>
              {c ? (
                <div className="kid-seq-slot-body">
                  {c.image ? (
                    <img className="kid-seq-slot-img" src={mediaUrl(c.image) || c.image} alt="" />
                  ) : null}
                  <p>{c.text}</p>
                </div>
              ) : (
                <p className="kid-seq-slot-empty">{active ? ui("ضع الحدث هنا", "Put the event here") : "…"}</p>
              )}
            </div>
          );
        })}
      </div>

      {pool.length ? (
        <div className="kid-pick-section">
          <div className="kid-pick-label">{ui("الأحداث — اضغط بالترتيب", "Events — tap in order")}</div>
          <div className="kid-seq-pool">
            {pool.map((id) => {
              const c = byId[id];
              if (!c) return null;
              return (
                <button
                  key={id}
                  type="button"
                  className="kid-seq-pick"
                  disabled={done || nextEmpty < 0}
                  onClick={() => pick(id)}
                >
                  {c.image ? <img src={mediaUrl(c.image) || c.image} alt="" /> : null}
                  <span>{c.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="kid-actions">
        <button type="button" className="kid-btn ghost" onClick={undoLast} disabled={done || filled === 0}>
          {ui("تراجع", "Undo")}
        </button>
        <button
          type="button"
          className="kid-btn primary"
          onClick={() => void check()}
          disabled={done || filled < cards.length}
        >
          {ui("تحقق من الترتيب", "Check the order")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} />
      {done ? <div className="kid-result">{ui("قصة مرتبة — يمكنك المتابعة", "Story ordered — you can continue")}</div> : null}
    </KidGameCard>
  );
}
