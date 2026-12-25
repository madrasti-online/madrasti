import { api } from "./client";
import { getApiBaseUrl } from "./config";

/** Hub Quran study base — WebView loads this for player/session/talqeen Repeat. */
export const HUB_QURAN_BASE = "https://madrasti.online/study/quran";

/** Prefer dashboard embed for personal memorisation (has left menu + echo Repeat). */
export const HUB_QURAN_DASHBOARD = "https://madrasti.online/dashboard/quran";

export type QuranPlayerWord = {
  position: number;
  text_uthmani: string;
  char_type_name?: string | null;
};

export type QuranPlayerVerse = {
  verse_number: number;
  verse_key: string;
  text_uthmani: string;
  words: QuranPlayerWord[];
};

export type QuranPlayerTimestamp = {
  verse_number?: number | null;
  verse_key?: string | null;
  timestamp_from?: number | null;
  timestamp_to?: number | null;
  segments?: Array<[number, number, number] | number[]>;
};

export type QuranPlayerPayload = {
  chapter: {
    chapter_number: number;
    name_arabic?: string;
    name_simple?: string;
    verses_count?: number;
  };
  verses: QuranPlayerVerse[];
  reciter?: { id: number; name_en: string; name_ar?: string | null } | null;
  audio?: { audio_url?: string | null } | null;
  timestamps: QuranPlayerTimestamp[];
  word_sync_ready: boolean;
  mode?: string;
  error?: string;
};

export const quranApi = {
  meStatus: () => api<Record<string, unknown>>("/modules/quran/me/status"),
  meChapters: () =>
    api<{
      chapters: Array<{
        chapter_number: number;
        name_arabic?: string;
        name_simple?: string;
        verses_count?: number;
        revelation_place?: string | null;
      }>;
    }>("/modules/quran/me/library/chapters"),
  meReciters: () =>
    api<{ reciters: Array<{ id: number; name_en: string; name_ar?: string | null }> }>("/modules/quran/me/reciters"),
  meToday: () => api<Record<string, unknown>>("/modules/quran/me/today"),
  meRevision: () => api<Record<string, unknown>>("/modules/quran/me/revision"),
  meProgress: () => api<Record<string, unknown>>("/modules/quran/me/progress"),
  meStartSession: () =>
    api<{ session?: { id: number }; programme?: Record<string, unknown> }>("/modules/quran/me/sessions/start", {
      method: "POST",
    }),
  meGetSession: (id: number) =>
    api<{
      session: Record<string, unknown>;
      player?: QuranPlayerPayload | null;
      steps?: string[];
    }>(`/modules/quran/me/sessions/${id}`),
  meSetStep: (id: number, body: { step: string; hide_text?: boolean }) =>
    api(`/modules/quran/me/sessions/${id}/step`, { method: "PATCH", body: JSON.stringify(body) }),
  mePlayerChapter: (n: number, reciterId?: number) =>
    api<QuranPlayerPayload>(
      `/modules/quran/me/player/chapter/${n}${reciterId ? `?reciter_id=${reciterId}` : ""}`,
    ),
  studentHomework: () =>
    api<{ assignments: Array<Record<string, unknown>>; read_only: boolean }>("/modules/quran/student/homework"),
  studentHomeworkGet: (id: number) =>
    api<{
      assignment: Record<string, unknown>;
      player?: QuranPlayerPayload | null;
      session?: Record<string, unknown> | null;
      read_only?: boolean;
    }>(`/modules/quran/student/homework/${id}`),
  studentStartSession: (assignmentId: number) =>
    api<{ session: Record<string, unknown> }>(`/modules/quran/student/homework/${assignmentId}/session`, {
      method: "POST",
    }),
  studentSetStep: (sessionId: number, body: { step: string; hide_text?: boolean }) =>
    api(`/modules/quran/student/sessions/${sessionId}/step`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  studentUploadRecording: (sessionId: number, form: FormData) =>
    api<{ recording: Record<string, unknown>; session: Record<string, unknown> }>(
      `/modules/quran/student/sessions/${sessionId}/recording`,
      { method: "POST", body: form },
    ),
  studentSubmit: (sessionId: number) =>
    api(`/modules/quran/student/sessions/${sessionId}/submit`, { method: "POST" }),
  meUploadRecording: (sessionId: number, form: FormData) =>
    api<{ recording: Record<string, unknown>; session: Record<string, unknown> }>(
      `/modules/quran/me/sessions/${sessionId}/recording`,
      { method: "POST", body: form },
    ),
  meSelfAssess: (sessionId: number, result: "mastered" | "needs_revision" | "needs_relearning") =>
    api(`/modules/quran/me/sessions/${sessionId}/self-assess`, {
      method: "POST",
      body: JSON.stringify({ result }),
    }),
  schoolHomework: () =>
    api<{ assignments: Array<Record<string, unknown>> }>("/modules/quran/school/homework"),
  schoolMonitor: (id: number) =>
    api<{
      assignment: Record<string, unknown>;
      students: Array<{
        student_id: number;
        student_name?: string;
        state: string;
        session?: { id: number } | null;
        recording?: { id: number; status?: string } | null;
        assessment?: { status?: string; feedback?: string | null } | null;
      }>;
    }>(`/modules/quran/school/homework/${id}/monitor`),
  schoolAssess: (
    sessionId: number,
    body: { status: "mastered" | "needs_revision" | "needs_relearning"; feedback?: string },
  ) =>
    api(`/modules/quran/school/sessions/${sessionId}/assess`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  recordingAudioPath: (recordingId: number) =>
    `${getApiBaseUrl()}/modules/quran/recordings/${recordingId}/audio`,
  /** Same catalog the website uses: Quran Foundation editions, via our API. */
  translationEditions: () =>
    api<{ editions: Array<{ id: number; language: string; name: string }> }>("/modules/quran/translations"),
  translationChapter: (editionId: number, chapter: number) =>
    api<{ verses: Record<string, string> }>(`/modules/quran/translations/${editionId}/chapters/${chapter}`),
  meProgramme: () => api<{ programme: Record<string, unknown> | null }>("/modules/quran/me/programme"),
  meAdjustProgramme: (body: { reciter_id?: number }) =>
    api<{ programme: Record<string, unknown> }>("/modules/quran/me/programme/adjust", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  putProgramme: (body: Record<string, unknown>) =>
    api<{ programme: Record<string, unknown> }>("/modules/quran/me/programme", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  parentChildren: () =>
    api<{ children: Array<Record<string, unknown>>; read_only: boolean }>("/modules/quran/parent/children"),
  parentHomework: (studentId: number) =>
    api<{ assignments: Array<Record<string, unknown>> }>(`/modules/quran/parent/children/${studentId}/homework`),
  parentProgress: (studentId: number) =>
    api<Record<string, unknown>>(`/modules/quran/parent/children/${studentId}/progress`),
  parentAssessments: (studentId: number) =>
    api<{ assessments: Array<Record<string, unknown>> }>(`/modules/quran/parent/children/${studentId}/assessments`),
  parentChildProgramme: (familyChildId: number) =>
    api<{ programme: Record<string, unknown> | null }>(`/modules/quran/parent/family-children/${familyChildId}/programme`),
  parentPutChildProgramme: (familyChildId: number, body: Record<string, unknown>) =>
    api<{ programme: Record<string, unknown> }>(`/modules/quran/parent/family-children/${familyChildId}/programme`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
};
