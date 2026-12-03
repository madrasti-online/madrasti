import { studyApi } from "@/lib/study-api";

export type SaveAttemptArgs = {
  lessonId: number;
  activityId?: number | null;
  lessonVersion: number;
  score: number;
  maxScore: number;
  source: string;
  result?: Record<string, unknown>;
};

export async function saveGameAttempt(args: SaveAttemptArgs) {
  const passed = args.maxScore > 0 && args.score >= args.maxScore;
  await studyApi.attempts.save({
    lesson_id: args.lessonId,
    activity_id: args.activityId ?? undefined,
    lesson_version: args.lessonVersion,
    score: args.score,
    max_score: args.maxScore,
    passed,
    result: { source: args.source, ...(args.result || {}) },
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("madrasti-activity-complete", {
        detail: {
          lessonId: args.lessonId,
          activityId: args.activityId ?? null,
          lessonVersion: args.lessonVersion,
          score: args.score,
          maxScore: args.maxScore,
          passed,
          source: args.source,
        },
      }),
    );
  }
  return { passed, score: args.score, maxScore: args.maxScore };
}

export function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function extractArabicWords(text: string, limit = 8): string[] {
  const words = Array.from(text.matchAll(/[\u0600-\u06FF]{2,}/g)).map((m) => m[0]);
  const uniq: string[] = [];
  for (const w of words) {
    if (!uniq.includes(w)) uniq.push(w);
    if (uniq.length >= limit) break;
  }
  return uniq;
}

export function splitLetters(word: string): string[] {
  // Keep base Arabic letters only (drop harakat) for child-friendly tiles
  return Array.from(word.replace(/[\u064B-\u0652\u0670\s]/g, ""));
}

export type LessonPage = { id: string; text: string };
export type LessonImage = { url?: string; prompt?: string };

export function normalizeTrueFalse(payload: Record<string, unknown> | null | undefined) {
  let questions = (payload?.questions as Array<Record<string, unknown>> | undefined) || [];
  // Seed single-prompt shape
  if (!questions.length && (payload?.prompt || payload?.question)) {
    questions = [payload as Record<string, unknown>];
  }
  return questions
    .map((q) => {
      const prompt = String(q.question || q.prompt || q.text || "").trim();
      const options = (q.options as string[] | undefined) || [];
      let correct = Boolean(q.correct === true || q.correct === "true" || q.answer === true);
      if (typeof q.answer === "number" && options.length) {
        const chosen = String(options[q.answer] || "").trim();
        correct = chosen === "صح" || chosen === "صحيح" || chosen.toLowerCase() === "true";
      } else if (typeof q.answer === "string") {
        const a = q.answer.trim();
        correct = a === "صح" || a === "صحيح" || a.toLowerCase() === "true";
      }
      const explanation = String(q.explanation || "").trim();
      const feedback =
        (q.feedback as { correct?: string; incorrect?: string } | undefined) ||
        (explanation
          ? { correct: explanation, incorrect: explanation }
          : undefined);
      return { question: prompt, correct, feedback };
    })
    .filter((q) => q.question);
}

export function normalizeMatching(payload: Record<string, unknown> | null | undefined) {
  const rawPairs = (payload?.pairs as unknown[] | undefined) || (payload?.items as unknown[] | undefined) || [];
  const pairs: Array<Record<string, unknown>> = rawPairs.map((p, i) => {
    if (Array.isArray(p) && p.length >= 2) {
      return { id: String(i), left: p[0], right: p[1] };
    }
    return (p || {}) as Record<string, unknown>;
  });
  const fromPairs = pairs
    .map((p, i) => {
      const left = String(p.left || p.term || p.word || "").trim();
      const image = (p.image || p.image_url || undefined) as string | undefined;
      let right = String(p.right || p.match || p.image_label || p.definition || "").trim();
      if (!right && image) right = left || "صورة";
      return { id: String(p.id || i), left, right, image };
    })
    .filter((p) => p.left && p.right);
  if (fromPairs.length) return fromPairs;

  // Demo / choice-based matching: prompt + options[answer]
  const questions = (payload?.questions as Array<Record<string, unknown>> | undefined) || [];
  return questions
    .map((q, i) => {
      const options = (q.options as string[] | undefined) || [];
      const ansIdx = typeof q.answer === "number" ? q.answer : -1;
      const right =
        (ansIdx >= 0 && options[ansIdx] ? String(options[ansIdx]) : "") ||
        String(q.right || q.match || "").trim();
      return {
        id: String(q.id || i),
        left: String(q.prompt || q.question || q.left || "").trim(),
        right,
        image: undefined as string | undefined,
      };
    })
    .filter((p) => p.left && p.right);
}

export function normalizeChoices(payload: Record<string, unknown> | null | undefined) {
  let questions =
    (payload?.questions as Array<Record<string, unknown>> | undefined) ||
    (payload?.items as Array<Record<string, unknown>> | undefined) ||
    [];
  if (!questions.length && payload?.prompt && (payload?.options || payload?.choices)) {
    questions = [payload as Record<string, unknown>];
  }
  return questions
    .map((q, i) => {
      const choices = (q.choices || q.options || []) as Array<string | Record<string, unknown>>;
      const opts = choices.map((c, j) =>
        typeof c === "string"
          ? { id: String(j), label: c, correct: false }
          : {
              id: String((c as Record<string, unknown>).id || j),
              label: String((c as Record<string, unknown>).label || (c as Record<string, unknown>).text || ""),
              correct: Boolean((c as Record<string, unknown>).correct),
            },
      );
      if (typeof q.correct_index === "number" && opts[q.correct_index as number]) {
        opts[q.correct_index as number].correct = true;
      }
      if (typeof q.answer_index === "number" && opts[q.answer_index as number]) {
        opts[q.answer_index as number].correct = true;
      }
      if (typeof q.answer === "number" && opts[q.answer]) {
        opts[q.answer].correct = true;
      }
      if (typeof q.answer === "string") {
        const a = String(q.answer);
        opts.forEach((o) => {
          if (o.label === a) o.correct = true;
        });
      }
      return {
        id: String(q.id || i),
        question: String(q.question || q.prompt || "").trim(),
        choices: opts.filter((o) => o.label),
        explanation: String(q.explanation || "").trim() || undefined,
      };
    })
    .filter((q) => q.question && q.choices.length >= 2);
}

export function normalizeFillBlanks(payload: Record<string, unknown> | null | undefined) {
  const items =
    (payload?.items as Array<Record<string, unknown>> | undefined) ||
    (payload?.questions as Array<Record<string, unknown>> | undefined) ||
    [];
  return items
    .map((it, i) => {
      const blanks = (it.blanks || it.answers || []) as string[];
      const text = String(it.text || it.sentence || it.question || "").trim();
      return {
        id: String(it.id || i),
        text,
        blanks: blanks.map((b) => String(b).trim()).filter(Boolean),
      };
    })
    .filter((it) => it.text && it.blanks.length);
}

export function normalizeDragDrop(payload: Record<string, unknown> | null | undefined) {
  const zones =
    (payload?.zones as Array<Record<string, unknown>> | undefined) ||
    (payload?.items as Array<Record<string, unknown>> | undefined) ||
    [];
  return zones
    .map((z, i) => ({
      id: String(z.id || i),
      label: String(z.label || z.zone || z.title || "").trim(),
      answer: String(z.answer || z.word || z.correct || "").trim(),
    }))
    .filter((z) => z.label && z.answer);
}

export function buildStorySequence(pages: LessonPage[], images: LessonImage[], cover?: string) {
  const cards = pages.map((p, i) => ({
    id: p.id || String(i),
    text: p.text.slice(0, 90),
    image: images[i]?.url || (i === 0 ? cover : undefined) || cover,
    order: i,
  }));
  return cards;
}

export function buildMemoryCards(pages: LessonPage[], cover?: string) {
  const words = extractArabicWords(pages.map((p) => p.text).join(" "), 4);
  const cards = words.flatMap((w, i) => [
    { id: `w-${i}-a`, pairId: `p-${i}`, label: w, kind: "word" as const, image: undefined as string | undefined },
    {
      id: `w-${i}-b`,
      pairId: `p-${i}`,
      label: w,
      kind: "image" as const,
      image: cover,
    },
  ]);
  return cards;
}

export function normalizeMemoryCards(payload: Record<string, unknown> | null | undefined) {
  const cards = (payload?.cards as Array<Record<string, unknown>> | undefined) || [];
  return cards
    .map((c, i) => ({
      id: String(c.id || i),
      pairId: String(c.pairId || c.pair_id || `p-${i}`),
      label: String(c.label || c.word || "").trim(),
      kind: (String(c.kind || "word") === "image" ? "image" : "word") as "word" | "image",
      image: (c.image || undefined) as string | undefined,
    }))
    .filter((c) => c.label || c.image);
}

export function normalizeStorySequence(payload: Record<string, unknown> | null | undefined) {
  const cards = (payload?.cards as Array<Record<string, unknown>> | undefined) || [];
  return cards
    .map((c, i) => ({
      id: String(c.id || i),
      text: String(c.text || "").trim(),
      image: (c.image || undefined) as string | undefined,
      order: typeof c.order === "number" ? c.order : i,
    }))
    .filter((c) => c.text);
}

export function buildLetterOrderFromStory(pages: LessonPage[]) {
  const words = extractArabicWords(pages.map((p) => p.text).join(" "), 8)
    .map((w) => w.replace(/[\u064B-\u0652\u0670]/g, ""))
    .filter((w) => w.length >= 3 && w.length <= 6);
  const word = words[0];
  if (!word) return null;
  return { word, letters: splitLetters(word) };
}

export function normalizeLetterOrder(payload: Record<string, unknown> | null | undefined) {
  const word = String(payload?.word || "").trim();
  const letters = (payload?.letters as string[] | undefined) || (payload?.tokens as string[] | undefined) || [];
  const answer = (payload?.answer as string[] | undefined) || [];
  const target = answer.length ? answer.join("") : word;
  if (!target && !letters.length) return null;
  return {
    word: target || word,
    letters: letters.length ? letters.map(String) : splitLetters(target || word),
  };
}
