/**
 * Teacher (school) data shapes — mirror the zip's mock data in madrasti.js
 * (`classesData`, `TAGS`, `studentLog`, `lessonLibrary`, `homeworkBundles`, `courseSessions`).
 */
import type { Tone } from "../../components/ui";

export type StudentTagKey = "attention" | "attendance" | "homework" | "reading" | "star" | "new";
export type ChipTone = "good" | "amber" | "rose" | "blue";

/** `TAGS` — chip tone + label for each student tag. */
export const TEACHER_TAGS: Record<StudentTagKey, [ChipTone, string]> = {
  attention: ["rose", "Needs attention"],
  attendance: ["rose", "Low attendance"],
  homework: ["amber", "Missing homework"],
  reading: ["amber", "Reading support"],
  star: ["blue", "Excelling"],
  new: ["blue", "New student"],
};

export type TeacherStudent = { id: string; name: string; att: number; hw: string; tags: StudentTagKey[] };

/** `classesData[id]`; `icon` is the `.list-icon` tone class ('' = brand). */
export type TeacherClass = {
  id: string;
  name: string;
  time: string;
  icon: "" | "blue" | "amber";
  students: TeacherStudent[];
  /** Roster size from the class API when individual student rows are not loaded. */
  studentCount?: number;
};

/** `studentLog[studentId][]`. */
export type StudentLogEntry = {
  k: "work" | "report";
  t: string;
  d?: string;
  text?: string;
  resource?: string;
};

export type LessonLibraryItem = { id: string; name: string; kind: string; subject: string; mins: number };

export type HomeworkBundle = {
  id: string;
  name: string;
  week: number;
  classId: string;
  due: string;
  lessons: string[];
  recipients: string[];
  completion: Record<string, string[]>;
};

export type CourseSession = {
  id: string;
  name: string;
  teacher: string;
  day: number;
  time: string;
  mins: number;
  mode: "Online" | "In person";
  status: "scheduled" | "live" | "ended" | "cancelled";
  startedAt?: number;
};

/** `needs(s)` — any tag whose chip is not blue. */
export const needsAttention = (s: TeacherStudent) => s.tags.some((t) => TEACHER_TAGS[t][0] !== "blue");

/** `initials(n)` */
export const initialsOf = (n: string) =>
  n
    .split(" ")
    .map((x) => x[0])
    .join("");

/** `bundleCompleted(b, id)` */
export const bundleCompleted = (b: HomeworkBundle, id: string) =>
  b.lessons.every((l) => (b.completion[id] || []).includes(l));

export const toneOfClass = (icon: TeacherClass["icon"]): Tone => (icon === "blue" ? "blue" : icon === "amber" ? "amber" : "brand");

/** `subjectOf(name)` */
export type Subject = "quran" | "arabic" | "tajweed" | "school" | "other";
export function subjectOf(name: string): Subject {
  const n = String(name).toLowerCase();
  return /tajweed/.test(n) ? "tajweed" : /quran|hifz/.test(n) ? "quran" : /arabic/.test(n) ? "arabic" : /school/.test(n) ? "school" : "other";
}
export const SUBJECT_LABEL: Record<Subject, string> = { quran: "Quran", arabic: "Arabic", tajweed: "Tajweed", school: "School", other: "Class" };
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** `timerText(seconds)` — hh:mm:ss. */
export const timerText = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
