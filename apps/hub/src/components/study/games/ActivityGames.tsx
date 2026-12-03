import {
  buildLetterOrderFromStory,
  buildMemoryCards,
  buildStorySequence,
  extractArabicWords,
  normalizeChoices,
  normalizeDragDrop,
  normalizeFillBlanks,
  normalizeLetterOrder,
  normalizeMatching,
  normalizeMemoryCards,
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
  TokenOrderGame,
  TracingGame,
} from "./ExtraGames";
import { ReadRecordGame } from "./ReadRecordGame";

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
};

/** Render a single linked activity — no auto-appended unrelated games. */
export function renderSingleActivity(act: Activity, ctx: ActivityRenderCtx) {
  const type = String(act.activity_type || "");
  const engine = String(act.engine || "custom");
  const title = String(act.title || "لعبة");
  const payload = (act.payload || {}) as Record<string, unknown>;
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
          reason="يلزم نص مشكّل لنشاط اقرأ وسجّل صوتك"
        />
      );
    }
    return (
      <ReadRecordGame
        key={`rr-${activityId}`}
        {...common}
        textVocalised={text}
        imageUrl={String(payload.image_url || pages[0]?.image_url || cover || "") || undefined}
        referenceAudioUrl={String(payload.reference_audio_url || payload.audio_url || "") || undefined}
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
          reason={String(payload.reason || act.description || "يحتاج وسائط عربية معتمدة قبل التفعيل")}
        />
      );
    }
  }

  if (type === "true_false") {
    const qs = normalizeTrueFalse(payload);
    const questions = qs.length ? qs : tfFromStory(pages);
    if (!questions.length) return null;
    return <TrueFalseGame key={`tf-${activityId}`} {...common} questions={questions} />;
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
    return (
      <LetterOrderGame
        key={`let-${activityId}`}
        {...common}
        word={letter.word}
        letters={letter.letters}
      />
    );
  }
  if (type === "sentence_order") {
    const tokens = ((payload.tokens as string[]) || []).map(String);
    const answer = ((payload.answer as string[]) || tokens).map(String);
    if (tokens.length < 2) return null;
    return (
      <TokenOrderGame
        key={`sent-${activityId}`}
        {...common}
        tokens={tokens}
        answer={answer}
        mode="sentence"
      />
    );
  }
  if (type === "classify") {
    const groups = ((payload.groups as string[]) || []).map(String);
    const items = ((payload.items as Array<Record<string, unknown>>) || []).map((it, i) => ({
      id: String(it.id || i),
      text: String(it.text || ""),
      answer: String(it.answer || ""),
    }));
    if (groups.length && items.length) {
      return <ClassifyGame key={`cls-${activityId}`} {...common} groups={groups} items={items} />;
    }
    const zones = normalizeDragDrop(payload);
    if (zones.length) return <DragDropGame key={`dd-${activityId}`} {...common} zones={zones} />;
  }
  if (type === "parsing") {
    const items = ((payload.items as Array<Record<string, unknown>>) || []).map((it) => ({
      word: String(it.word || ""),
      role: String(it.role || ""),
      case: String(it.case || ""),
      mark: String(it.mark || ""),
    }));
    if (items.length) {
      return (
        <ParsingGame
          key={`parse-${activityId}`}
          {...common}
          sentence={String(payload.sentence || "")}
          items={items}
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
    const cards = ((payload.cards as Array<Record<string, unknown>>) || []).map((c, i) => ({
      id: String(c.id || i),
      word: String(c.word || ""),
      meaning: String(c.meaning || "") || undefined,
      image: (c.image as string | undefined) || undefined,
      example: String(c.example || "") || undefined,
    }));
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
      <p className="text-sm text-muted-foreground">نوع النشاط: {type || engine || "غير معروف"}</p>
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
}: {
  activity: Activity;
  pages: LessonPage[];
  images: LessonImage[];
  cover?: string;
  lessonId: number;
  lessonVersion: number;
}) {
  return (
    <KidSoundProvider>
      {renderSingleActivity(activity, { pages, images, cover, lessonId, lessonVersion })}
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
