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
  // Attempt is always accepted — wrong answers still unlock «التالي» and go to the report.
  const passed = args.maxScore > 0 && args.score >= args.maxScore;
  await studyApi.attempts.save({
    lesson_id: args.lessonId,
    activity_id: args.activityId ?? undefined,
    lesson_version: args.lessonVersion,
    score: args.score,
    max_score: args.maxScore,
    passed,
    result: {
      source: args.source,
      report: true,
      outcome: passed ? "passed" : "failed",
      ...(args.result || {}),
    },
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
          // Always treat as step-complete so the learner can go next.
          passed,
          allowNext: true,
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
  // Recording jobs (merged from library_meta) → approved human audio per job id.
  const jobList = (payload?.recording_jobs as Array<Record<string, unknown>> | undefined) || [];
  const approvedAudioByJob = new Map<string, string>();
  for (const j of jobList) {
    const id = String(j.id || "").trim();
    const url = String(j.audio_url || "").trim();
    if (id && url && String(j.recording_status || "") === "recorded") approvedAudioByJob.set(id, url);
  }
  return questions
    .map((q, i) => {
      const audioJobId = String(q.audio_job_id || payload?.audio_job_id || "").trim();
      // Importer flags audio-dependent questions explicitly; older payloads are untouched.
      const audioRequired = Boolean(q.audio_required || payload?.audio_required);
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
      const correctIds = new Set(
        ((q.correct_option_ids as string[] | undefined) || []).map((x) => String(x)),
      );
      if (correctIds.size) {
        opts.forEach((o) => {
          if (correctIds.has(o.id)) o.correct = true;
        });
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
        audioUrl:
          String(q.audio_url || q.audio || payload?.audio_url || payload?.audio || "").trim() ||
          (audioRequired && audioJobId ? approvedAudioByJob.get(audioJobId) : "") ||
          undefined,
        audioRequired,
        audioOnlyBeforeAnswer: Boolean(
          q.audio_only_before_answer ||
            q.student_transcript_visibility === "after_submission_only" ||
            payload?.audio_only_before_answer,
        ),
      };
    })
    .filter((q) => q.question && q.choices.length >= 2);
}

export function normalizeFillBlanks(payload: Record<string, unknown> | null | undefined) {
  const items =
    (payload?.items as Array<Record<string, unknown>> | undefined) ||
    (payload?.questions as Array<Record<string, unknown>> | undefined) ||
    [];
  const jobs = (payload?.recording_jobs as Array<Record<string, unknown>> | undefined) || [];
  const audioByJob = new Map<string, string>();
  for (const j of jobs) {
    const id = String(j.id || "").trim();
    const url = String(j.audio_url || j.public_url || (j.clip as { public_url?: string } | undefined)?.public_url || "").trim();
    if (id && url) audioByJob.set(id, url);
  }
  const mapped = items
    .map((it, i) => {
      const accepted = (it.accepted_answers as string[] | undefined) || [];
      const blanks = ((it.blanks || it.answers || accepted) as string[]).map((b) => String(b).trim()).filter(Boolean);
      let text = String(it.text || it.sentence || it.question || it.prompt || "").trim();
      // Prompt-only curriculum items (e.g. «اسم المفعول من كتب») → show big prompt + blank
      if (text && blanks.length && !text.includes("___") && !blanks.some((b) => text.includes(b))) {
        text = `${text} ___`;
      }
      const jobId = String(it.audio_job_id || "").trim();
      const audioUrl =
        String(it.audio_url || it.audio || "").trim() ||
        (jobId ? audioByJob.get(jobId) || "" : "") ||
        undefined;
      const optionBank = (
        ((it.options || it.choices || payload?.options || []) as Array<string | Record<string, unknown>>) || []
      )
        .map((c) =>
          typeof c === "string"
            ? c.trim()
            : String((c as Record<string, unknown>).text || (c as Record<string, unknown>).label || "").trim(),
        )
        .filter(Boolean);
      const listenWrite = Boolean(
        audioUrl ||
          it.audio_only_before_answer ||
          it.student_transcript_visibility === "after_submission_only" ||
          jobId,
      );
      // Prompt-only with a single accepted answer and no distractors → typed write-in
      // (avoid a word bank that only contains the correct chip).
      const typedWrite =
        !listenWrite &&
        !optionBank.length &&
        blanks.length === 1 &&
        !String(it.text || it.sentence || "").trim();
      return {
        id: String(it.id || i),
        text,
        blanks,
        options: optionBank,
        audioUrl: audioUrl || undefined,
        listenWrite,
        typedWrite,
      };
    })
    .filter((it) => it.text && it.blanks.length);

  if (mapped.length) return mapped;

  // Top-level fill_blank: { prompt, accepted_answers }
  const prompt = String(payload?.prompt || payload?.question || "").trim();
  const accepted = ((payload?.accepted_answers || payload?.answers || []) as string[])
    .map((b) => String(b).trim())
    .filter(Boolean);
  if (prompt && accepted.length) {
    return [
      {
        id: "0",
        text: prompt.includes("___") ? prompt : `${prompt} ___`,
        blanks: accepted,
        options: [],
        listenWrite: false,
        typedWrite: accepted.length === 1,
      },
    ];
  }
  return [];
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

const DEFAULT_PARSE_ROLES = [
  "مبتدأ",
  "خبر",
  "فاعل",
  "مفعول به",
  "فعل مضارع",
  "فعل ماض",
  "فعل أمر",
  "اسم مجرور",
  "جار ومجرور",
  "نعت",
  "حال",
  "مضاف إليه",
  "اسم كان",
  "خبر كان",
  "اسم إن",
  "خبر إن",
];
const DEFAULT_PARSE_CASES = ["مرفوع", "منصوب", "مجرور", "مجزوم", "مبني"];
const DEFAULT_PARSE_MARKS = [
  "الضمة الظاهرة",
  "الضمة المقدرة",
  "الفتحة الظاهرة",
  "الفتحة المقدرة",
  "الكسرة الظاهرة",
  "الكسرة المقدرة",
  "السكون",
  "الواو",
  "الألف",
  "الياء",
  "ثبوت النون",
  "حذف النون",
  "حذف حرف العلة",
];

/** Batch parsing is often one target_word + answer_fields; player expects items[]. */
export function normalizeParsing(payload: Record<string, unknown> | null | undefined): {
  sentence: string;
  prompt?: string;
  items: { word: string; role: string; case: string; mark: string }[];
  roleChoices: string[];
  caseChoices: string[];
  markChoices: string[];
} | null {
  if (!payload) return null;
  const sentence = String(payload.sentence || "").trim();
  const prompt = String(payload.prompt || payload.instruction || "").trim() || undefined;
  const fields = (payload.answer_fields as Record<string, unknown> | undefined) || {};
  const rawItems = (payload.items as unknown[]) || [];

  let items = rawItems
    .map((it) => {
      if (!it || typeof it !== "object") return null;
      const o = it as Record<string, unknown>;
      const word = String(o.word || o.target_word || o.text || "").trim();
      const role = String(o.role || o.function || "").trim();
      const caze = String(o.case || o.i3rab_case || "").trim();
      const mark = String(o.mark || o.sign || o.ending || "").trim();
      if (!word) return null;
      return { word, role, case: caze, mark };
    })
    .filter(Boolean) as { word: string; role: string; case: string; mark: string }[];

  if (!items.length) {
    const word = String(payload.target_word || payload.word || "").trim();
    const role = String(payload.role || fields.role || "").trim();
    const caze = String(payload.case || fields.case || "").trim();
    const mark = String(payload.mark || fields.mark || "").trim();
    if (word) {
      items = [{ word, role, case: caze, mark }];
    }
  }
  if (!items.length) return null;

  const uniq = (xs: string[]) => Array.from(new Set(xs.filter(Boolean)));
  const roleChoices = uniq([...items.map((i) => i.role), ...DEFAULT_PARSE_ROLES]);
  const caseChoices = uniq([...items.map((i) => i.case), ...DEFAULT_PARSE_CASES]);
  const markChoices = uniq([...items.map((i) => i.mark), ...DEFAULT_PARSE_MARKS]);

  return { sentence, prompt, items, roleChoices, caseChoices, markChoices };
}

/** Batch classify uses nested groups[{label,items[]}]; player uses flat groups[] + items[{text,answer}]. */
export function normalizeClassify(payload: Record<string, unknown> | null | undefined): {
  groups: string[];
  items: { id: string; text: string; answer: string }[];
  prompt?: string;
} | null {
  if (!payload) return null;
  const prompt = String(payload.prompt || payload.instruction || "").trim() || undefined;
  const rawGroups = (payload.groups as unknown[]) || (payload.categories as unknown[]) || [];
  const flatItems = (payload.items as unknown[]) || [];

  // Nested: [{ label: "اسم", items: ["شجرة", ...] }, ...]
  const nested =
    rawGroups.length > 0 &&
    rawGroups.every((g) => g && typeof g === "object" && !Array.isArray(g));

  if (nested) {
    const groups: string[] = [];
    const items: { id: string; text: string; answer: string }[] = [];
    let n = 0;
    for (const g of rawGroups) {
      const o = g as Record<string, unknown>;
      const label = String(o.label || o.name || o.title || "").trim();
      if (!label) continue;
      groups.push(label);
      const members = (o.items as unknown[]) || (o.words as unknown[]) || [];
      for (const m of members) {
        const text =
          typeof m === "string"
            ? m.trim()
            : String((m as Record<string, unknown>)?.text || (m as Record<string, unknown>)?.word || "").trim();
        if (!text) continue;
        n += 1;
        items.push({ id: `c${n}`, text, answer: label });
      }
    }
    if (groups.length && items.length) return { groups, items, prompt };
  }

  const groups = rawGroups
    .map((g) => (typeof g === "string" ? g.trim() : String((g as { label?: string })?.label || "").trim()))
    .filter(Boolean);
  const items = flatItems
    .map((it, i) => {
      if (typeof it === "string") return { id: String(i), text: it.trim(), answer: "" };
      const o = (it || {}) as Record<string, unknown>;
      return {
        id: String(o.id || i),
        text: String(o.text || o.word || o.label || "").trim(),
        answer: String(o.answer || o.group || o.category || "").trim(),
      };
    })
    .filter((it) => Boolean(it.text));
  if (groups.length && items.length) return { groups, items, prompt };
  return null;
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

function tokenText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return String(o.text ?? o.label ?? o.letter ?? o.word ?? "").trim();
  }
  return "";
}

export function normalizeLetterOrder(payload: Record<string, unknown> | null | undefined) {
  const word = String(payload?.word || "").trim();
  const raw =
    (payload?.letters as unknown[] | undefined) ||
    (payload?.tokens as unknown[] | undefined) ||
    [];
  const tokenItems = raw.map((t, i) => {
    if (typeof t === "string") return { id: `t${i + 1}`, text: t.trim() };
    if (t && typeof t === "object") {
      const o = t as Record<string, unknown>;
      return {
        id: String(o.id ?? `t${i + 1}`),
        text: tokenText(t),
      };
    }
    return { id: `t${i + 1}`, text: "" };
  }).filter((t) => t.text);
  const byId = Object.fromEntries(tokenItems.map((t) => [t.id, t.text]));
  const correctIds = ((payload?.correct_token_ids as unknown[]) || []).map(String);
  const answerFromIds = correctIds.map((id) => byId[id]).filter(Boolean);
  const answerFromPayload = ((payload?.answer as unknown[]) || []).map(tokenText).filter(Boolean);
  const letters = tokenItems.map((t) => t.text);
  const answer = answerFromIds.length
    ? answerFromIds
    : answerFromPayload.length
      ? answerFromPayload
      : letters;
  const target = answer.length ? answer.join("") : word;
  if (!target && !letters.length) return null;
  return {
    word: target || word,
    letters: letters.length ? letters : splitLetters(target || word),
  };
}
