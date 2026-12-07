import {
  buildLetterOrderFromStory,
  buildMemoryCards,
  buildStorySequence,
  extractArabicWords,
  normalizeChoices,
  normalizeClassify,
  normalizeDragDrop,
  normalizeFillBlanks,
  normalizeLetterOrder,
  normalizeMatching,
  normalizeMemoryCards,
  normalizeParsing,
  normalizeStorySequence,
  normalizeTrueFalse,
  type LessonImage,
  type LessonPage,
} from "./game-utils";
import { TrueFalseGame } from "./TrueFalseGame";
import { MatchingGame } from "./MatchingGame";
import { MemoryGame } from "./MemoryGame";
import { LetterOrderGame } from "./LetterOrderGame";
import { StorySequenceGame } from "./StorySequenceGame";
import { MultipleChoiceGame } from "./MultipleChoiceGame";
import { FillBlanksGame } from "./FillBlanksGame";
import { DragDropGame } from "./DragDropGame";
import { KidSoundProvider } from "./KidGameChrome";
import {
  ClassifyGame,
  ConjugationGame,
  FlashcardGame,
  HotspotGame,
  ParsingGame,
  PendingMediaGame,
  TeacherReviewGame,
  TokenOrderGame,
  TracingGame,
} from "./ExtraGames";
import { ReadRecordGame } from "./ReadRecordGame";

import { ui } from "@/lib/i18n";
type Activity = Record<string, unknown>;

function tfFromStory(pages: LessonPage[]) {
  const sentences = pages
    .flatMap((p) => p.text.split(/[.!؟\n]+/))
    .map((s) => s.trim())
    .filter((s) => s.length > 12)
    .slice(0, 2);
  if (!sentences.length) return [];
  const out = sentences.map((s) => ({
    question: s,
    correct: true,
    feedback: {
      correct: "أحسنت! هذا من نص القصة.",
      incorrect: "راجع نص القصة مرة أخرى.",
    },
  }));
  out.push({
    question: "نام الأطفال في الحديقة طوال الليل دون طعام.",
    correct: false,
    feedback: {
      correct: "صحيح، هذه العبارة ليست من القصة.",
      incorrect: "هذه العبارة غير موجودة في القصة.",
    },
  });
  return out;
}

function matchingFromStory(pages: LessonPage[], cover?: string) {
  const words = extractArabicWords(pages.map((p) => p.text).join(" "), 4);
  return words.map((w, i) => ({
    id: String(i),
    left: w,
    right: `كلمة من القصة (${i + 1})`,
    image: cover,
  }));
}

function fillFromStory(pages: LessonPage[]) {
  const text = pages[0]?.text || "";
  const words = extractArabicWords(text, 2);
  if (!words.length || !text.includes(words[0])) return [];
  return [{ id: "1", text, blanks: words.slice(0, 1) }];
}

export type ActivityRenderCtx = {
  pages: LessonPage[];
  images: LessonImage[];
  cover?: string;
  lessonId: number;
  lessonVersion: number;
  libraryMeta?: Record<string, unknown>;
};

function mergeLibraryPayload(
  act: Activity,
  libraryMeta?: Record<string, unknown>,
): Record<string, unknown> {
  const payload = { ...((act.payload || {}) as Record<string, unknown>) };
  const meta = libraryMeta || {};
  if (!payload.questions && Array.isArray(meta.questions)) {
    payload.questions = meta.questions;
  }
  if (!payload.recording_jobs && Array.isArray(meta.recording_jobs)) {
    payload.recording_jobs = meta.recording_jobs;
  }
  if (!payload.instruction_ar && meta.instruction_ar) {
    payload.instruction_ar = meta.instruction_ar;
  }
  return payload;
}

/** Render a single linked activity — no auto-appended unrelated games. */
export function renderSingleActivity(act: Activity, ctx: ActivityRenderCtx) {
  const type = String(act.activity_type || "");
  const engine = String(act.engine || "custom");
  const title = String(act.title || ui("لعبة", "Activity"));
  const payload = mergeLibraryPayload(act, ctx.libraryMeta);
  const activityId = Number(act.id);
  const common = {
    title,
    lessonId: ctx.lessonId,
    activityId,
    lessonVersion: ctx.lessonVersion,
  };
  const { pages, cover, images } = ctx;

  if (engine === "h5p") {
    const hasPayload = Boolean(
      (Array.isArray(payload.questions) && payload.questions.length) ||
        (Array.isArray(payload.pairs) && payload.pairs.length) ||
        (Array.isArray(payload.items) && payload.items.length) ||
        (Array.isArray(payload.cards) && payload.cards.length),
    );
    if (!hasPayload) return null;
  }

  if (type === "read_record" || type === "pronunciation") {
    const text =
      String(payload.text_vocalised || payload.text || act.description || pages[0]?.text || "").trim();
    if (!text) {
      return (
        <PendingMediaGame
          key={`rr-pending-${activityId}`}
          {...common}
          reason={ui("يلزم نص مشكّل لنشاط اقرأ وسجّل صوتك", "This activity needs fully vowelled text")}
        />
      );
    }
    const refAllowed =
      payload.reference_audio_playback_allowed !== false &&
      payload.timing_review_required !== true &&
      payload.audio_status !== "review_required";
    const refUrl = refAllowed
      ? String(payload.reference_audio_url || payload.audio_url || "") || undefined
      : undefined;
    return (
      <ReadRecordGame
        key={`rr-${activityId}`}
        {...common}
        textVocalised={text}
        imageUrl={String(payload.image_url || pages[0]?.image_url || cover || "") || undefined}
        referenceAudioUrl={refUrl}
        maxAttempts={Number(payload.max_attempts || 5)}
        recordingRequired={payload.recording_required !== false}
      />
    );
  }

  if (payload.disabled || type === "dictation" || type === "interactive_video") {
    if (type === "dictation" || type === "interactive_video" || payload.disabled) {
      return (
        <PendingMediaGame
          key={`pending-${activityId}`}
          {...common}
          reason={String(payload.reason || act.description || ui("يحتاج وسائط عربية معتمدة قبل التفعيل", "Needs approved Arabic media before it is enabled"))}
        />
      );
    }
  }

  if (type === "true_false") {
    const qs = normalizeTrueFalse(payload);
    const questions = qs.length ? qs : tfFromStory(pages);
    if (!questions.length) return null;
    return (
      <TrueFalseGame
        key={`tf-${activityId}`}
        {...common}
        questions={questions}
        instructionAudioUrl={
          String(payload.instruction_audio_url || payload.audio_url || "") || undefined
        }
        instructionText={String(payload.intro || act.description || "") || undefined}
      />
    );
  }
  if (type === "matching" || type === "image_match" || type === "word_match") {
    const pairs = normalizeMatching(payload);
    const usePairs = pairs.length ? pairs : matchingFromStory(pages, cover);
    if (!usePairs.length) return null;
    return <MatchingGame key={`match-${activityId}`} {...common} pairs={usePairs} />;
  }
  if (type === "fill_blanks" || type === "fill_blank" || type === "drag_text") {
    const choiceQs = normalizeChoices(payload);
    if (choiceQs.length) {
      return <MultipleChoiceGame key={`fb-mc-${activityId}`} {...common} questions={choiceQs} />;
    }
    const items = normalizeFillBlanks(payload);
    const useItems = items.length ? items : fillFromStory(pages);
    if (!useItems.length) return null;
    return <FillBlanksGame key={`blank-${activityId}`} {...common} items={useItems} />;
  }
  if (type === "assessment" || type === "dialogue" || type === "multiple_choice") {
    const choices = normalizeChoices(payload);
    if (choices.length) {
      // Audio-dependent questions stay locked until an approved human recording is attached.
      if (choices.some((c) => c.audioRequired && !c.audioUrl)) {
        return (
          <PendingMediaGame
            key={`mc-pending-${activityId}`}
            {...common}
            reason={ui("يحتاج تسجيلًا صوتيًا معتمدًا قبل التفعيل", "Needs an approved recording before it is enabled")}
          />
        );
      }
      return <MultipleChoiceGame key={`mc-${activityId}`} {...common} questions={choices} />;
    }
  }
  if (type === "story_sequence" || type === "sequencing" || type === "story_order") {
    const fromPayload = normalizeStorySequence(payload);
    const cards = fromPayload.length ? fromPayload : buildStorySequence(pages, images, cover);
    if (cards.length < 2) return null;
    return <StorySequenceGame key={`seq-${activityId}`} {...common} cards={cards} />;
  }
  if (type === "memory") {
    const fromPayload = normalizeMemoryCards(payload);
    const cards = fromPayload.length >= 4 ? fromPayload : buildMemoryCards(pages, cover);
    if (cards.length < 4) return null;
    return <MemoryGame key={`mem-${activityId}`} {...common} cards={cards} />;
  }
  if (type === "letter_order") {
    const fromPayload = normalizeLetterOrder(payload);
    const letter = fromPayload || buildLetterOrderFromStory(pages);
    if (!letter) return null;
    const page0 = (pages[0] || {}) as Record<string, unknown>;
    const instruction =
      String(payload.prompt || payload.instruction || page0.sentence || page0.note || "").trim() ||
      undefined;
    return (
      <LetterOrderGame
        key={`let-${activityId}`}
        {...common}
        word={letter.word}
        letters={letter.letters}
        instruction={instruction}
      />
    );
  }
  if (type === "sentence_order") {
    const rawTokens = (payload.tokens as unknown[]) || [];
    const tokenItems = rawTokens
      .map((t, i) => {
        if (typeof t === "string") return { id: `t${i + 1}`, text: t };
        if (t && typeof t === "object") {
          const o = t as Record<string, unknown>;
          return {
            id: String(o.id ?? `t${i + 1}`),
            text: String(o.text ?? o.label ?? o.word ?? o.t ?? "").trim(),
          };
        }
        return { id: `t${i + 1}`, text: "" };
      })
      .filter((t) => t.text);
    const byId = Object.fromEntries(tokenItems.map((t) => [t.id, t.text]));
    const correctIds = ((payload.correct_token_ids as unknown[]) || []).map(String);
    const answerFromIds = correctIds.map((id) => byId[id]).filter(Boolean);
    const answerFromPayload = ((payload.answer as unknown[]) || [])
      .map((a) => (typeof a === "string" ? a : String((a as { text?: string })?.text || "")))
      .filter(Boolean);
    const pool = tokenItems.map((t) => t.text);
    const answer = answerFromIds.length
      ? answerFromIds
      : answerFromPayload.length
        ? answerFromPayload
        : pool;
    if (pool.length < 2) return null;
    const page0 = (pages[0] || {}) as Record<string, unknown>;
    const defs = Array.isArray(page0.definitions) ? (page0.definitions as { label?: string; text?: string }[]) : [];
    const fromDefs = defs
      .map((d) => {
        const label = String(d?.label || "").trim();
        if (label === "التعليمات" || label === "تعليمات") return String(d?.text || "").trim();
        return "";
      })
      .find(Boolean);
    // Never fall back to sentence/answer text — that spoils the ordering game
    const instruction =
      String(payload.prompt || payload.instruction || fromDefs || page0.note || "").trim() ||
      "رتّب الكلمات لتكوين جملة مفيدة.";
    return (
      <TokenOrderGame
        key={`sent-${activityId}`}
        {...common}
        tokens={pool}
        answer={answer}
        mode="sentence"
        instruction={instruction}
      />
    );
  }
  if (type === "classify") {
    const classified = normalizeClassify(payload);
    if (classified) {
      return (
        <ClassifyGame
          key={`cls-${activityId}`}
          {...common}
          groups={classified.groups}
          items={classified.items}
          instruction={classified.prompt}
        />
      );
    }
    const zones = normalizeDragDrop(payload);
    if (zones.length) return <DragDropGame key={`dd-${activityId}`} {...common} zones={zones} />;
  }
  if (type === "parsing") {
    const parsed = normalizeParsing(payload);
    if (parsed) {
      return (
        <ParsingGame
          key={`parse-${activityId}`}
          {...common}
          sentence={parsed.sentence}
          items={parsed.items}
          instruction={parsed.prompt}
          roleChoices={parsed.roleChoices}
          caseChoices={parsed.caseChoices}
          markChoices={parsed.markChoices}
        />
      );
    }
  }
  if (type === "conjugation") {
    const items = ((payload.items as Array<Record<string, unknown>>) || []).map((it) => ({
      pronoun: String(it.pronoun || ""),
      answer: String(it.answer || ""),
    }));
    if (items.length) {
      return (
        <ConjugationGame
          key={`conj-${activityId}`}
          {...common}
          verb={String(payload.verb || "")}
          tense={String(payload.tense || "") || undefined}
          items={items}
        />
      );
    }
  }
  if (type === "hotspot") {
    const region = (payload.region || {}) as { x: number; y: number; width: number; height: number };
    return (
      <HotspotGame
        key={`hot-${activityId}`}
        {...common}
        image={String(payload.image || "") || undefined}
        prompt={String(payload.prompt || "") || undefined}
        region={region}
      />
    );
  }
  if (type === "flashcard") {
    let cards = ((payload.cards as Array<Record<string, unknown>>) || []).map((c, i) => ({
      id: String(c.id || i),
      word: String(c.word || ""),
      meaning: String(c.meaning || "") || undefined,
      image: (c.image as string | undefined) || undefined,
      example: String(c.example || "") || undefined,
    }));
    // If seed/payload omitted sibling words, rebuild from vocabulary page definitions
    if (cards.length <= 1) {
      const defs = (pages[0] as { definitions?: Array<{ label?: string; text?: string; role?: string }> } | undefined)
        ?.definitions;
      const meaningDefs = (defs || []).filter((d) => d.role === "meaning" || d.role === "example");
      if (meaningDefs.length > cards.length) {
        const coverImg = images[0]?.url || cover;
        cards = meaningDefs.map((d, i) => ({
          id: String(i),
          word: String(d.label || d.text || ""),
          meaning: String(d.text || d.label || "") || undefined,
          image: coverImg || undefined,
          example: undefined as string | undefined,
        }));
      }
    }
    if (cards.length) return <FlashcardGame key={`fc-${activityId}`} {...common} cards={cards} />;
  }
  if (type === "tracing") {
    return (
      <TracingGame
        key={`tr-${activityId}`}
        {...common}
        letter={String(payload.letter || "ب")}
        instruction={String(payload.instruction || "") || undefined}
      />
    );
  }
  if (type === "teacher_review") {
    return (
      <TeacherReviewGame
        key={`trev-${activityId}`}
        {...common}
        prompt={String(payload.prompt || title || "")}
        rubric={((payload.rubric as Array<{ criterion?: string; points?: number }>) || []).map((r) => ({
          criterion: r.criterion,
          points: r.points,
        }))}
        rubricMaxPoints={Number(payload.rubric_max_points || 0) || undefined}
      />
    );
  }
  if (type === "custom") {
    const choices = normalizeChoices(payload);
    if (choices.length) return <MultipleChoiceGame key={`mc-${activityId}`} {...common} questions={choices} />;
    const zones = normalizeDragDrop(payload);
    if (zones.length) return <DragDropGame key={`dd-${activityId}`} {...common} zones={zones} />;
    const pairs = normalizeMatching(payload);
    if (pairs.length) return <MatchingGame key={`cm-${activityId}`} {...common} pairs={pairs} />;
  }
  return (
    <div className="kid-game" key={`unk-${activityId}`}>
      <header className="kid-game-head">
        <h2 style={{ margin: 0 }}>{title}</h2>
      </header>
      <p className="text-sm text-muted-foreground">{ui("نوع النشاط:", "Activity type:")} {type || engine || ui("غير معروف", "unknown")}</p>
    </div>
  );
}

export function ActivityStep({
  activity,
  pages,
  images,
  cover,
  lessonId,
  lessonVersion,
  libraryMeta,
}: {
  activity: Activity;
  pages: LessonPage[];
  images: LessonImage[];
  cover?: string;
  lessonId: number;
  lessonVersion: number;
  libraryMeta?: Record<string, unknown>;
}) {
  return (
    <KidSoundProvider>
      {renderSingleActivity(activity, { pages, images, cover, lessonId, lessonVersion, libraryMeta })}
    </KidSoundProvider>
  );
}

/** Legacy multi-render — only linked DB activities, never auto-derived extras. */
export function ActivityGames({
  activities,
  pages,
  images,
  cover,
  lessonId,
  lessonVersion,
}: {
  activities: Activity[];
  pages: LessonPage[];
  images: LessonImage[];
  cover?: string;
  lessonId: number;
  lessonVersion: number;
}) {
  return (
    <KidSoundProvider>
      <div className="kid-games-stack">
        {activities.map((act) =>
          renderSingleActivity(act, { pages, images, cover, lessonId, lessonVersion }),
        )}
      </div>
    </KidSoundProvider>
  );
}
