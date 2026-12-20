import type { IconName } from "../../../components/icons/Icon";

/** `selfLessonStatus()` result. */
export type SelfLessonStatus = "done" | "current" | "upcoming" | "locked";
export type SelfLessonKind = "lesson" | "checkpoint" | "assessment";
/** Drawings of `selfArt(kind)`. */
export type SelfArtKind = "family" | "school" | "wave" | "chat" | "star" | "target";

/** One node of the Arabic journey (`selfUnits[].lessons[]` + its status). */
export type SelfLesson = {
  id: string;
  title: string;
  /** Arabic title (`l.ar`). */
  ar: string;
  mins: number;
  kind: SelfLessonKind;
  art: SelfArtKind;
  status: SelfLessonStatus;
};

export type SelfUnit = { id: string; title: string; lessons: SelfLesson[] };

/** `selfLessonContent(l)`: words to read, explanation and one check question. */
export type SelfLessonContent = {
  /** [arabic, meaning] pairs. */
  words: [string, string][];
  explain: string;
  q: string;
  choices: string[];
  answer: number;
};

/** Per-verse memorisation marks (`selfQuran.marks[i]`). */
export type SelfVerseMarks = { practised: boolean; self: boolean; parent: boolean };

/** A Quran memorisation/revision plan (`selfQuran`, `selfRevision`, `selfOlderRevision`). */
export type SelfQuranPlan = {
  surah: string;
  surahAr: string;
  reciter: string;
  /** Words per verse. */
  verses: string[][];
  /** Real ayah numbers from the server, when the list is not the whole surah. */
  verseNumbers?: number[];
  marks: SelfVerseMarks[];
  /** Only on the current memorisation plan. */
  target?: string;
  /** 0-based indexes of today's new verses. */
  today?: number[];
  recent?: string;
  older?: string;
};

export type SelfAccess = { arabic: boolean; quran: boolean };

export type SelfBadge = { icon: IconName; name: string; earned: boolean };

export type SelfWeekDayState = "done" | "rest" | "today" | "next";
export type SelfWeekDay = { day: string; state: SelfWeekDayState; date?: number };

export type SelfTone = "" | "blue" | "amber" | "violet" | "rose";

/** `PRACTICE_CATS` entry + learner progress for it. */
export type SelfPracticeCategory = {
  id: string;
  label: string;
  icon: IconName;
  tone: SelfTone;
  /** 0–100; absent for "mistakes". */
  pct?: number;
  /** Only for the "mistakes" category. */
  mistakes?: number;
  locked?: boolean;
  recommended?: boolean;
};

export type SelfPracticeQuestion = { q: string; choices: string[]; answer: number };
export type SelfMistake = { lesson: string; q: string; answer: string };

export type SelfStudentContext = { id: "school" | "tutor" | "self"; label: string; sub: string };
