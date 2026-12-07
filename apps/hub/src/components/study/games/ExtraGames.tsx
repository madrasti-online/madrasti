import { useMemo, useState } from "react";
import { BookOpen, Layers, MousePointerClick, PenLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { mediaUrl } from "@/lib/api";
import { FeedbackBanner, KidGameCard, useAutoClearFeedback, useKidSound } from "./KidGameChrome";
import { saveGameAttempt, shuffle } from "./game-utils";
import { studyApi } from "@/lib/study-api";

import { ui } from "@/lib/i18n";
type Common = {
  title: string;
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
};

export function TokenOrderGame({
  title,
  tokens,
  answer,
  lessonId,
  activityId,
  lessonVersion,
  mode = "sentence",
  instruction,
}: Common & { tokens: string[]; answer: string[]; mode?: "sentence" | "letter"; instruction?: string }) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [pool, setPool] = useState(() => shuffle(tokens.map((t, i) => ({ id: `${t}-${i}`, t }))));
  const [built, setBuilt] = useState<{ id: string; t: string }[]>([]);
  const [done, setDone] = useState(false);
  const current = built.map((b) => b.t);
  const target = answer.length ? answer : tokens;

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
    const ok = current.length === target.length && current.every((t, i) => t === target[i]);
    if (ok) {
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
          source: mode === "letter" ? "kid-letter-order" : "kid-sentence-order",
          result: { answer: current },
        });
        toast.success(ui("تم حفظ النتيجة", "Score saved"));
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
  };

  const chipClass = mode === "letter" ? "kid-letter-tile" : "kid-word-chip";

  return (
    <KidGameCard title={title} eyebrow={mode === "letter" ? ui("ترتيب الحروف", "Letter order") : ui("ترتيب الجملة", "Sentence order")} icon={<Layers />}>
      {instruction ? <p className="kid-order-ask" dir="rtl">{instruction}</p> : null}

      <div className="kid-order-slots" dir="rtl" aria-label={ui("الترتيب الحالي", "Current order")}>
        {target.map((_, i) => {
          const item = built[i];
          return (
            <div key={`slot-${i}`} className={`kid-order-slot ${item ? "filled" : ""}`}>
              {item ? item.t : i + 1}
            </div>
          );
        })}
      </div>

      <div className="kid-letter-pool kid-order-pool" dir="rtl">
        {pool.map((p) => (
          <button
            key={p.id}
            type="button"
            className={chipClass}
            onClick={() => pick(p.id)}
            disabled={done}
          >
            {p.t}
          </button>
        ))}
      </div>

      <div className="kid-actions">
        <button type="button" className="kid-btn" onClick={undo} disabled={done || !built.length}>
          {ui("تراجع", "Undo")}
        </button>
        <button
          type="button"
          className="kid-btn primary"
          onClick={() => void check()}
          disabled={done || built.length < target.length}
        >
          {ui("تحقّق", "Check")}
        </button>
      </div>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}

export function ClassifyGame({
  title,
  groups,
  items,
  instruction,
  lessonId,
  activityId,
  lessonVersion,
}: Common & {
  groups: string[];
  items: { id: string; text: string; answer: string }[];
  instruction?: string;
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [placed, setPlaced] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const remaining = items.filter((it) => !placed[it.id]);
  const groupList = groups.filter(Boolean);
  const groupHint = groupList.length ? groupList.join(ui(" أو ", " or ")) : ui("المجموعة المناسبة", "the right group");
  const shortPrompt = (instruction || "").trim();
  const kidHowTo =
    shortPrompt && shortPrompt.length > 8 && !/^صن[َّّ]*ف\.?$/u.test(shortPrompt)
      ? shortPrompt
      : `${ui("ضع كل كلمة في صندوقها:", "Put each word in its box:")} ${groupHint}`;

  const assign = (group: string) => {
    if (done || !selected) return;
    sound.playTap();
    setPlaced((p) => ({ ...p, [selected]: group }));
    setSelected(null);
  };

  const check = async () => {
    if (done) return;
    let score = 0;
    if (items.some((it) => !it.answer) && activityId != null) {
      try {
        const res = await studyApi.attempts.checkActivity(activityId, { kind: "classify", placed });
        score = Number(res.score || 0);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        return;
      }
    } else {
      for (const it of items) {
        if (placed[it.id] === it.answer) score += 1;
      }
    }
    const maxScore = items.length;
    const ok = score === maxScore;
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
        score,
        maxScore,
        source: "kid-classify",
        result: { placed },
      });
      toast.success(`${ui("تم حفظ النتيجة", "Score saved")} ${score}/${maxScore}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const stepHint = done
    ? ui("أحسنت — راجع النتيجة", "Well done — check the result")
    : !remaining.length
      ? ui("اضغط «تحقّق» للتأكيد", "Press “Check” to confirm")
      : selected
        ? `${ui("٢) الآن اضغط على الصندوق:", "2) Now tap the box:")} ${groupHint}`
        : ui("١) اضغط على كلمة من الصندوق الأصفر", "1) Tap a word from the yellow box");

  return (
    <KidGameCard title={title} eyebrow={ui("تصنيف", "Sorting")} icon={<Layers />}>
      <p className="kid-game-instruction mb-2">{kidHowTo}</p>
      <div className={`kid-select-hint ${selected ? "is-pick-bin" : "is-pick-word"}`} role="status">
        {stepHint}
      </div>
      {remaining.length ? (
        <div className="kid-pick-section">
          <div className="kid-pick-label">{ui("الكلمات — اضغط للاختيار", "Words — tap to choose")}</div>
          <div className="kid-letter-pool kid-word-picks mb-3">
            {remaining.map((it) => (
              <button
                key={it.id}
                type="button"
                className={`kid-word-chip ${selected === it.id ? "selected" : ""}`}
                onClick={() => {
                  sound.playTap();
                  setSelected(it.id);
                }}
                disabled={done}
              >
                {it.text}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className={`kid-bin-grid ${groupList.length <= 2 ? "cols-2" : groupList.length === 3 ? "cols-3" : ""}`}>
        {groupList.map((g) => {
          const inBin = items.filter((it) => placed[it.id] === g);
          return (
            <button
              key={g}
              type="button"
              className={`kid-drop-bin ${selected ? "awaiting" : ""} ${done ? "is-done" : ""}`}
              onClick={() => assign(g)}
              disabled={done || !selected}
            >
              <div className="kid-drop-bin-title">{g}</div>
              {inBin.length ? (
                <ul className="kid-drop-bin-list">
                  {inBin.map((it) => (
                    <li key={it.id}>{it.text}</li>
                  ))}
                </ul>
              ) : (
                <div className="kid-drop-bin-empty">{selected ? ui("اضغط هنا ↓", "Tap here ↓") : ui("ضع الكلمات هنا", "Put the words here")}</div>
              )}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="kid-btn primary mt-3"
        onClick={() => void check()}
        disabled={done || Object.keys(placed).length < items.length}
      >
        {ui("تحقّق", "Check")}
      </button>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}

export function ParsingGame({
  title,
  sentence,
  items,
  instruction,
  roleChoices,
  caseChoices,
  markChoices,
  lessonId,
  activityId,
  lessonVersion,
}: Common & {
  sentence: string;
  items: { word: string; role: string; case: string; mark: string }[];
  instruction?: string;
  roleChoices?: string[];
  caseChoices?: string[];
  markChoices?: string[];
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const roles = useMemo(
    () => roleChoices?.length ? roleChoices : Array.from(new Set(items.map((i) => i.role).filter(Boolean))),
    [items, roleChoices],
  );
  const cases = useMemo(
    () => caseChoices?.length ? caseChoices : Array.from(new Set(items.map((i) => i.case).filter(Boolean))),
    [items, caseChoices],
  );
  const marks = useMemo(
    () => markChoices?.length ? markChoices : Array.from(new Set(items.map((i) => i.mark).filter(Boolean))),
    [items, markChoices],
  );
  const [idx, setIdx] = useState(0);
  const [role, setRole] = useState("");
  const [caze, setCaze] = useState("");
  const [mark, setMark] = useState("");
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const current = items[idx];
  const maxScore = items.length * 3;

  const submitWord = async () => {
    if (!current || done || !role || !caze || !mark) return;
    let gained = 0;
    if (!current.role && activityId != null) {
      try {
        const res = await studyApi.attempts.checkActivity(activityId, {
          kind: "parsing",
          index: idx,
          word: current.word,
          role,
          case: caze,
          mark,
        });
        gained = Number(res.gained || 0);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        return;
      }
    } else {
      if (role === current.role) gained += 1;
      if (caze === current.case) gained += 1;
      if (mark === current.mark) gained += 1;
    }
    const nextScore = score + gained;
    setScore(nextScore);
    if (gained === 3) {
      sound.playCorrect();
      setFeedback("correct");
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
    if (idx + 1 >= items.length) {
      setDone(true);
      try {
        await saveGameAttempt({
          lessonId,
          activityId,
          lessonVersion,
          score: nextScore,
          maxScore,
          source: "kid-parsing",
          result: { sentence },
        });
        toast.success(`${ui("تم حفظ الإعراب", "Parsing saved")} ${nextScore}/${maxScore}`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } else {
      setIdx((i) => i + 1);
      setRole("");
      setCaze("");
      setMark("");
    }
  };

  if (!current) return null;

  const stripHarakat = (s: string) =>
    s.replace(/[\u064B-\u0652\u0670\u0640]/g, "").replace(/[^\u0600-\u06FF0-9A-Za-z]/g, "");

  const renderSentence = (text: string, word: string) => {
    const raw = (text || "").trim();
    const target = (word || "").trim();
    if (!raw) return null;
    const tokens = raw.split(/(\s+)/);
    const targetKey = stripHarakat(target);
    let matched = false;
    return tokens.map((tok, i) => {
      if (!tok.trim()) {
        return <span key={i}>{tok}</span>;
      }
      const isTarget =
        !matched &&
        !!targetKey &&
        (tok === target || stripHarakat(tok) === targetKey);
      if (isTarget) matched = true;
      return (
        <span key={i} className={isTarget ? "kid-parse-token is-target" : "kid-parse-token"}>
          {tok}
        </span>
      );
    });
  };

  return (
    <KidGameCard title={title} eyebrow={ui("إعراب", "Parsing (i‘rab)")} icon={<BookOpen />}>
      <p className="kid-parse-ask" dir="rtl">
        {instruction?.trim() || "أَعْرِبِ الْكَلِمَةَ الْمُحَدَّدَةَ."}
        {items.length > 1 ? ` (${idx + 1}/${items.length})` : ""}
      </p>

      <div className="kid-prompt-card kid-parse-sentence-card" dir="rtl">
        <span className="kid-prompt-text kid-parse-sentence">{renderSentence(sentence, current.word)}</span>
      </div>

      <p className="kid-parse-word-line" dir="rtl">
        {ui("الكلمة:", "Word:")} <strong>{current.word}</strong>
      </p>

      <div className="grid gap-3">
        <label className="kid-parse-field">
          {ui("١) الوظيفة", "1) Function")}
          <select className="kid-parse-select" value={role} onChange={(e) => setRole(e.target.value)} disabled={done}>
            <option value="">{ui("اختر…", "Choose…")}</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="kid-parse-field">
          {ui("٢) الحالة", "2) Case")}
          <select className="kid-parse-select" value={caze} onChange={(e) => setCaze(e.target.value)} disabled={done}>
            <option value="">{ui("اختر…", "Choose…")}</option>
            {cases.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="kid-parse-field">
          {ui("٣) العلامة", "3) Mark")}
          <select className="kid-parse-select" value={mark} onChange={(e) => setMark(e.target.value)} disabled={done}>
            <option value="">{ui("اختر…", "Choose…")}</option>
            {marks.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="kid-btn primary mt-3" onClick={() => void submitWord()} disabled={done || !role || !caze || !mark}>
        {ui("تأكيد", "Confirm")}
      </button>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}

export function ConjugationGame({
  title,
  verb,
  tense,
  items,
  lessonId,
  activityId,
  lessonVersion,
}: Common & { verb: string; tense?: string; items: { pronoun: string; answer: string }[] }) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);

  const check = async () => {
    if (done) return;
    let score = 0;
    for (const it of items) {
      if ((answers[it.pronoun] || "").trim() === it.answer.trim()) score += 1;
    }
    const maxScore = items.length;
    if (score === maxScore) {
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
        score,
        maxScore,
        source: "kid-conjugation",
        result: { verb, tense, answers },
      });
      toast.success(`${ui("تم حفظ التصريف", "Conjugation saved")} ${score}/${maxScore}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <KidGameCard title={title} eyebrow={ui("صرف", "Morphology")} icon={<PenLine />}>
      <p className="mb-3">
        {ui("الفعل:", "Verb:")} <strong>{verb}</strong>
        {tense ? ` · ${tense}` : ""}
      </p>
      <div className="grid gap-2">
        {items.map((it) => (
          <label key={it.pronoun} className="text-sm grid grid-cols-[80px_1fr] items-center gap-2">
            <span>{it.pronoun}</span>
            <input
              className="rounded-md border px-3 py-2"
              value={answers[it.pronoun] || ""}
              onChange={(e) => setAnswers((a) => ({ ...a, [it.pronoun]: e.target.value }))}
              disabled={done}
              dir="rtl"
            />
          </label>
        ))}
      </div>
      <button type="button" className="kid-btn primary mt-3" onClick={() => void check()} disabled={done}>
        {ui("تحقّق", "Check")}
      </button>
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}

export function HotspotGame({
  title,
  image,
  prompt,
  region,
  lessonId,
  activityId,
  lessonVersion,
}: Common & {
  image?: string;
  prompt?: string;
  region: { x: number; y: number; width: number; height: number };
}) {
  const sound = useKidSound();
  const { feedback, setFeedback } = useAutoClearFeedback();
  const [done, setDone] = useState(false);

  const onClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (done || !image) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const hit =
      x >= region.x &&
      x <= region.x + region.width &&
      y >= region.y &&
      y <= region.y + region.height;
    if (hit) {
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
          source: "kid-hotspot",
          result: { x, y },
        });
        toast.success(ui("أحسنت!", "Well done!"));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    } else {
      sound.playWrong();
      setFeedback("wrong");
    }
  };

  return (
    <KidGameCard title={title} eyebrow={ui("اكتشف الصورة", "Explore the picture")} icon={<MousePointerClick />}>
      {prompt ? <p className="mb-2">{prompt}</p> : null}
      {image ? (
        <button type="button" className="relative w-full overflow-hidden rounded-xl border p-0" onClick={(e) => void onClick(e)} disabled={done}>
          <img src={mediaUrl(image) || image} alt="" className="w-full max-h-80 object-contain bg-muted" />
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">{ui("الصورة غير متوفرة", "The picture is not available")}</p>
      )}
      <FeedbackBanner kind={feedback} />
    </KidGameCard>
  );
}

export function FlashcardGame({
  title,
  cards,
  lessonId,
  activityId,
  lessonVersion,
}: Common & {
  cards: { id: string; word?: string; meaning?: string; image?: string; example?: string }[];
}) {
  const sound = useKidSound();
  const [idx, setIdx] = useState(0);
  const [done, setDone] = useState(false);
  const card = cards[idx];

  const finish = async () => {
    if (done) return;
    setDone(true);
    sound.playWin();
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: cards.length,
        maxScore: cards.length,
        source: "kid-flashcard",
        result: { viewed: cards.length },
      });
      toast.success(ui("أكملت البطاقات", "You finished the cards"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  if (!card) return null;
  return (
    <KidGameCard title={title} eyebrow={ui("بطاقات", "Flashcards")} icon={<Sparkles />}>
      <div className="rounded-2xl border p-4 text-center space-y-3">
        {card.image ? (
          <img src={mediaUrl(card.image) || card.image} alt="" className="mx-auto h-36 object-contain" />
        ) : null}
        <div className="text-3xl font-extrabold" dir="rtl">
          {card.word}
        </div>
        {card.meaning ? <p className="text-sm text-muted-foreground">{card.meaning}</p> : null}
        {card.example ? <p className="text-sm">{card.example}</p> : null}
      </div>
      <div className="flex justify-between gap-2 mt-3">
        <button type="button" className="kid-btn" disabled={idx === 0} onClick={() => setIdx((i) => Math.max(0, i - 1))}>
          {ui("السابق", "Previous")}
        </button>
        {idx + 1 < cards.length ? (
          <button
            type="button"
            className="kid-btn primary"
            onClick={() => {
              sound.playTap();
              setIdx((i) => i + 1);
            }}
          >
            {ui("التالي", "Next")}
          </button>
        ) : (
          <button type="button" className="kid-btn primary" onClick={() => void finish()} disabled={done}>
            {ui("إنهاء", "Finish")}
          </button>
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-2">
        {idx + 1} / {cards.length}
      </p>
    </KidGameCard>
  );
}

export function PendingMediaGame({
  title,
  reason,
  lessonId,
  activityId,
  lessonVersion,
  allowComplete = true,
}: Common & { reason?: string; allowComplete?: boolean }) {
  const sound = useKidSound();
  const [done, setDone] = useState(false);
  const mark = async () => {
    if (done || !allowComplete) return;
    setDone(true);
    sound.playTap();
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: 0,
        maxScore: 0,
        source: "kid-pending-media",
        result: { status: "awaiting_media", reason },
      });
      toast.message(ui("تم تسجيل الاطلاع — بانتظار الوسائط المعتمدة", "Viewing recorded — waiting for approved media"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <KidGameCard title={title} eyebrow={ui("قيد المراجعة", "Under review")} icon={<BookOpen />}>
      <p className="text-sm">{reason || ui("هذا النشاط يحتاج صوت أو فيديو عربي معتمد قبل التفعيل.", "This activity needs approved Arabic audio or video before it is enabled.")}</p>
      <p className="text-xs text-muted-foreground mt-2">{ui("لا يُحتسب درجة تلقائية للنطق الصوتي.", "Pronunciation is not scored automatically.")}</p>
      <button type="button" className="kid-btn mt-3" onClick={() => void mark()} disabled={done}>
        {done ? ui("تم التسجيل", "Recorded") : ui("اطّلعت — متابعة", "I have seen it — continue")}
      </button>
    </KidGameCard>
  );
}

export function TeacherReviewGame({
  title,
  prompt,
  rubric,
  rubricMaxPoints,
  lessonId,
  activityId,
  lessonVersion,
}: Common & {
  prompt?: string;
  rubric?: { criterion?: string; points?: number }[];
  rubricMaxPoints?: number;
}) {
  const sound = useKidSound();
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const submit = async () => {
    if (done || !text.trim()) {
      toast.message(ui("اكتب إجابتك أولاً", "Write your answer first"));
      return;
    }
    setDone(true);
    sound.playTap();
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: 0,
        maxScore: rubricMaxPoints || 0,
        source: "kid-teacher-review",
        result: {
          grading: "teacher_review",
          response: text.trim(),
          rubric: rubric || [],
          model_answer_hidden: true,
        },
      });
      toast.message(ui("تم إرسال الإجابة لمراجعة المعلّم", "Answer sent for teacher review"));
    } catch (e) {
      setDone(false);
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <KidGameCard title={title || ui("إجابة مفتوحة", "Open answer")} eyebrow={ui("مراجعة المعلّم", "Teacher review")} icon={<PenLine />}>
      {prompt ? <p className="mb-3 text-sm leading-7">{prompt}</p> : null}
      {rubric?.length ? (
        <ul className="mb-3 list-disc space-y-1 pr-5 text-xs text-muted-foreground">
          {rubric.map((r, i) => (
            <li key={i}>
              {r.criterion || ui("معيار", "Criterion")}
              {r.points != null ? ` (${r.points})` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        className="min-h-[120px] w-full rounded-xl border bg-background p-3 text-sm"
        dir="rtl"
        value={text}
        disabled={done}
        onChange={(e) => setText(e.target.value)}
        placeholder={ui("اكتب إجابتك هنا…", "Write your answer here…")}
      />
      <button type="button" className="kid-btn primary mt-3" onClick={() => void submit()} disabled={done}>
        {done ? ui("أُرسلت للمراجعة", "Sent for review") : ui("إرسال للمعلّم", "Send to the teacher")}
      </button>
    </KidGameCard>
  );
}

export function TracingGame({
  title,
  letter,
  instruction,
  lessonId,
  activityId,
  lessonVersion,
}: Common & { letter: string; instruction?: string }) {
  const sound = useKidSound();
  const [done, setDone] = useState(false);
  const finish = async () => {
    if (done) return;
    setDone(true);
    sound.playWin();
    try {
      await saveGameAttempt({
        lessonId,
        activityId,
        lessonVersion,
        score: 0,
        maxScore: 0,
        source: "kid-tracing",
        result: { letter, grading: "manual" },
      });
      toast.message(ui("تم إرسال التتبع للمراجعة اليدوية", "Tracing sent for manual review"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <KidGameCard title={title} eyebrow={ui("تتبع", "Tracing")} icon={<PenLine />}>
      {instruction ? <p className="mb-2 text-sm">{instruction}</p> : null}
      <div className="flex h-40 items-center justify-center rounded-2xl border-2 border-dashed text-6xl font-bold">{letter}</div>
      <button type="button" className="kid-btn primary mt-3" onClick={() => void finish()} disabled={done}>
        {ui("أنهيت التتبع", "I finished tracing")}
      </button>
    </KidGameCard>
  );
}
