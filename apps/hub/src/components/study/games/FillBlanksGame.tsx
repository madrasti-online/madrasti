import { useMemo, useState } from "react";
import { PencilLine } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Item = { id: string; text: string; blanks: string[] };

function tokenize(text: string, blanks: string[]) {
  // Replace first occurrence of each blank with a slot marker
  let remaining = text;
  const parts: Array<{ type: "text" | "blank"; value: string; blankIndex?: number }> = [];
  blanks.forEach((blank, blankIndex) => {
    const idx = remaining.indexOf(blank);
    if (idx === -1) {
      return;
    }
    if (idx > 0) parts.push({ type: "text", value: remaining.slice(0, idx) });
    parts.push({ type: "blank", value: blank, blankIndex });
    remaining = remaining.slice(idx + blank.length);
  });
  if (remaining) parts.push({ type: "text", value: remaining });
  if (!parts.some((p) => p.type === "blank")) {
    return [{ type: "text" as const, value: text }, ...blanks.map((b, blankIndex) => ({ type: "blank" as const, value: b, blankIndex }))];
  }
  return parts;
}

export function FillBlanksGame({
  title,
  items,
  lessonId,
  activityId,
  lessonVersion,
}: {
  title: string;
  items: Item[];
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const item = items[0];
  const parts = useMemo(() => (item ? tokenize(item.text, item.blanks) : []), [item]);
  const bank = useMemo(() => shuffle((item?.blanks || []).map((b, i) => ({ id: `${b}-${i}`, word: b }))), [item]);
  const [slots, setSlots] = useState<Record<number, string>>({});
  const [pool, setPool] = useState(bank);
  const [done, setDone] = useState(false);

  if (!item) return null;

  const place = (blankIndex: number, wordId: string) => {
    if (done) return;
    const word = pool.find((p) => p.id === wordId);
    if (!word) return;
    sound.playTap();
    const prev = slots[blankIndex];
    setSlots((s) => ({ ...s, [blankIndex]: word.word }));
    setPool((p) => {
      let next = p.filter((x) => x.id !== wordId);
      if (prev) next = [...next, { id: `${prev}-back-${Date.now()}`, word: prev }];
      return next;
    });
  };

  const check = async () => {
    if (done) return;
    let correct = 0;
    item.blanks.forEach((b, i) => {
      if (slots[i] === b) correct += 1;
    });
    const ok = correct === item.blanks.length;
    if (ok) {
      sound.playCorrect();
      sound.playWin();
      setFeedback("correct");
      setDone(true);
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: correct,
        maxScore: item.blanks.length,
        source: "kid-fill-blanks",
        result: { slots },
      });
      toast.success(`${ui("تم حفظ النتيجة", "Score saved")} ${correct}/${item.blanks.length}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KidGameCard title={title || ui("أكمل الفراغ", "Fill in the blank")} eyebrow={ui("سحب الكلمات", "Drag the words")} icon={<PencilLine />}>
      <div className="kid-select-hint is-pick-word" role="status">
        {ui("اقرأ السؤال ثم اضغط الكلمة المناسبة للفراغ", "Read the question, then tap the word that fits the blank")}
      </div>
      <div className="kid-blanks-sentence" dir="rtl">
        {parts.map((p, i) =>
          p.type === "text" ? (
            <span key={i}>{p.value}</span>
          ) : (
            <span key={i} className={`kid-blank-slot ${slots[p.blankIndex!] ? "filled" : ""}`}>
              {slots[p.blankIndex!] || "؟؟؟"}
              {!done && pool[0] ? (
                <button type="button" className="kid-blank-fill" onClick={() => place(p.blankIndex!, pool[0].id)}>
                  {ui("ضع كلمة", "Place word")}
                </button>
              ) : null}
            </span>
          ),
        )}
      </div>
      <div className="kid-pick-label">{ui("الكلمات — اضغط للاختيار", "Words — tap to choose")}</div>
      <div className="kid-word-bank kid-word-picks">
        {pool.map((w) => (
          <button
            key={w.id}
            type="button"
            className="kid-word-chip"
            disabled={done}
            onClick={() => {
              const empty = item.blanks.findIndex((_, i) => !slots[i]);
              if (empty >= 0) place(empty, w.id);
            }}
          >
            {w.word}
          </button>
        ))}
      </div>
      <div className="kid-actions">
        <button type="button" className="kid-btn primary" onClick={() => void check()} disabled={done || Object.keys(slots).length < item.blanks.length}>
          {ui("تحقق", "Check")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}
