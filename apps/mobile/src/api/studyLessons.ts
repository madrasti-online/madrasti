import { api } from "./client";

export type StudyLessonPage = {
  id?: string | number;
  title?: string;
  text?: string;
  sentence?: string;
  image?: string;
  image_url?: string;
  audio?: string;
  audio_url?: string;
  audio_status?: string;
  audio_approved?: boolean;
  audio_playback_allowed?: boolean;
  text_display?: string;
  kind?: string;
  note?: string;
  canonical_explanation_ar?: string;
  definitions?: Array<{ word?: string; meaning?: string; ar?: string; en?: string; label?: string; text?: string; role?: string }>;
};

export type StudyLessonActivity = {
  id: number;
  title?: string | null;
  description?: string | null;
  activity_type?: string | null;
  sequence?: number;
  payload?: Record<string, unknown> | null;
};

export type StudyLessonPayload = {
  id: number;
  title: string;
  cover_url?: string | null;
  current_version?: number;
  content?: { pages?: StudyLessonPage[]; player_mode?: string };
  pages?: StudyLessonPage[];
  activities?: StudyLessonActivity[];
  canonical_pages_source?: string;
};

function pageAudioAllowed(p: StudyLessonPage): boolean {
  if (p.audio_playback_allowed === false) return false;
  if (p.audio_approved === true) return true;
  if (String(p.audio_status || "").toLowerCase() === "approved") return true;
  return Boolean(p.audio_url || p.audio) && p.audio_status == null && p.audio_approved == null;
}

export function lessonPages(lesson: StudyLessonPayload): StudyLessonPage[] {
  const fromContent = lesson.content?.pages;
  if (Array.isArray(fromContent) && fromContent.length) return fromContent;
  if (Array.isArray(lesson.pages) && lesson.pages.length) return lesson.pages;
  return [];
}

export function pageBody(p: StudyLessonPage): string {
  return String(p.text || p.sentence || "").trim();
}

export function pageImage(p: StudyLessonPage): string | null {
  const u = p.image_url || p.image;
  return u ? String(u) : null;
}

export function pageAudio(p: StudyLessonPage): string | null {
  if (!pageAudioAllowed(p)) return null;
  const u = p.audio_url || p.audio;
  return u ? String(u) : null;
}

export const studyLessonsApi = {
  get: (id: number) => api<StudyLessonPayload>(`/modules/study/lessons/${id}`),
  saveProgress: (body: {
    lesson_id: number;
    lesson_version?: number;
    percent: number;
    completed?: boolean;
    resume?: Record<string, unknown>;
  }) => api("/modules/study/progress", { method: "POST", body: JSON.stringify(body) }),
};
