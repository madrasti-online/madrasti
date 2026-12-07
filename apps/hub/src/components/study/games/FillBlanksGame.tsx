import { useMemo, useState } from "react";
import { PencilLine } from "lucide-react";
import { toast } from "sonner";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { KidSpeakButton } from "./KidSpeakButton";
import { saveGameAttempt, shuffle } from "./game-utils";

import { ui } from "@/lib/i18n";
type Item = {
  id: string;
  text: string;
  blanks: string[];
  options?: string[];
  audioUrl?: string;
  listenWrite?: boolean;
  /** Prompt-only write-in (no audio, no distractor bank) */
  typedWrite?: boolean;
};

function tokenize(text: string, blanks: string[]) {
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

function normAr(s: string) {
  return String(s || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/\s+/g, " ")
    .trim();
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
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const item = items[index] || items[0];
  const listenMode = Boolean(item?.listenWrite || item?.audioUrl);
  const typedMode = Boolean(item?.typedWrite) && !listenMode;
  const writeMode = listenMode || typedMode;
  const parts = useMemo(() => (item && !writeMode ? tokenize(item.text, item.blanks) : []), [item, writeMode]);
  const bank = useMemo(() => {
    if (!item || writeMode) return [];
    const correct = (item.blanks || []).map((b, i) => ({ id: `${b}-${i}`, word: b }));
    const extras = (item.options || [])
      .filter((o) => o && !(item.blanks || []).includes(o))
      .map((o, i) => ({ id: `opt-${o}-${i}`, word: o }));
    return shuffle([...correct, ...extras]);
  }, [item, writeMode]);
  const [slots, setSlots] = useState<Record<number, string>>({});
  const [typed, setTyped] = useState("");
  const [pool, setPool] = useState(bank);
  const [done, setDone] = useState(false);

  if (!item) return null;

  const resetLocal = (nextItem: Item | undefined) => {
    setSlots({});
    setTyped("");
    if (!nextItem || nextItem.listenWrite || nextItem.audioUrl || nextItem.typedWrite) {
      setPool([]);
      return;
    }
    const correct = (nextItem.blanks || []).map((b, i) => ({ id: `${b}-${i}`, word: b }));
    const extras = (nextItem.options || [])
      .filter((o) => o && !(nextItem.blanks || []).includes(o))
      .map((o, i) => ({ id: `opt-${o}-${i}`, word: o }));
    setPool(shuffle([...correct, ...extras]));
  };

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
    if (writeMode) {
      const ok = item.blanks.some((b) => normAr(b) === normAr(typed));
      correct = ok ? 1 : 0;
    } else {
      item.blanks.forEach((b, i) => {
        if (slots[i] === b) correct += 1;
      });
    }
    const max = writeMode ? 1 : item.blanks.length;
    const ok = correct === max;
    const nextScore = score + correct;
    setScore(nextScore);
    if (ok) {
      sound.playCorrect();
      setFeedback("correct");
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }

    window.setTimeout(async () => {
      const next = index + 1;
      if (next >= items.length) {
        setDone(true);
        if (ok) sound.playWin();
        try {
          await saveGameAttempt({
            lessonId,
            activityId,
            lessonVersion,
            score: nextScore,
            maxScore: writeMode ? items.length : items.reduce((n, it) => n + it.blanks.length, 0),
            source: listenMode ? "kid-listen-write" : typedMode ? "kid-typed-write" : "kid-fill-blanks",
            result: writeMode ? { typed, index } : { slots },
          });
          const maxTotal = writeMode ? items.length : items.reduce((n, it) => n + it.blanks.length, 0);
          toast.message(
            nextScore >= maxTotal
              ? `${ui("تم حفظ النتيجة", "Score saved")} ${nextScore}/${maxTotal}`
              : `${ui("سُجّل في التقرير", "Recorded in your report")} ${nextScore}/${maxTotal} — ${ui("يمكنك المتابعة", "you can continue")}`,
          );
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      } else {
        setIndex(next);
        resetLocal(items[next]);
      }
    }, 700);
  };

  if (writeMode) {
    const promptText = String(item.text || "")
      .replace(/\s*___+\s*/g, " ")
      .trim();
    return (
      <KidGameCard
        title={title || (listenMode ? ui("إملاء صوتي", "Dictation") : ui("أجب كتابةً", "Write the answer"))}
        eyebrow={listenMode ? ui("استماع وكتابة", "Listen and write") : ui("كتابة الإجابة", "Write the answer")}
        icon={<PencilLine />}
      >
        <div className="kid-progress">
          <span>
            {index + 1} / {items.length}
          </span>
          <span>{score} {ui("نقطة", "points")}</span>
        </div>
        {!done ? (
          <>
            {listenMode ? (
              <KidSpeakButton
                key={`listen-${item.id}-${index}`}
                audioUrl={item.audioUrl}
                label={ui("استمع للكلمة", "Listen to the word")}
                hint={ui("اضغط التشغيل، ثم اكتب ما سمعت", "Press play, then write what you heard")}
              />
            ) : null}
            <div className="kid-prompt-card" dir="rtl">
              <span className="kid-prompt-label">{ui("السؤال", "Question")} {index + 1}</span>
              <span className="kid-prompt-text">
                {listenMode
                  ? item.audioUrl
                    ? ui("استمع للكلمة ثم اكتبها", "Listen to the word, then write it")
                    : ui("هذا إملاء صوتي — الصوت غير جاهز بعد", "This is a dictation — the audio is not ready yet")
                  : promptText || ui("اكتب الإجابة الصحيحة", "Write the correct answer")}
              </span>
            </div>
            <label className="kid-listen-write">
              <span>{listenMode ? ui("اكتب ما سمعت", "Write what you heard") : ui("اكتب الإجابة", "Write the answer")}</span>
              <input
                dir="rtl"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={ui("اكتب هنا…", "Write here…")}
                disabled={done}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
            </label>
            <div className="kid-actions">
              <button type="button" className="kid-btn primary" onClick={() => void check()} disabled={done || !typed.trim()}>
                {ui("تحقق", "Check")}
              </button>
            </div>
            <FeedbackBanner kind={feedback} />
          </>
        ) : (
          <div className="kid-result">
            <div className="kid-result-score">
              {score}/{items.length}
            </div>
            <p>{ui("أحسنت — انتهيت", "Well done — you are finished")}</p>
          </div>
        )}
      </KidGameCard>
    );
  }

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
