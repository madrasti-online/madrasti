import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

async function quranFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const t = getAccessToken();
  const url = `${API_BASE}/modules/quran${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(t ? { Authorization: `Bearer ${t}` } : {}),
        ...(init?.headers || {}),
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(
      `Cannot reach Quran API (${API_BASE}). ${msg}. Sign in again if your session expired, then retry.`,
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as { detail?: string }).detail || `HTTP ${res.status}`;
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return data as T;
}

export type DiagnosticTest = {
  key: string;
  label: string;
  status: string;
  http_status?: number | null;
  duration_ms?: number | null;
  detail?: string | null;
  extra?: Record<string, unknown>;
};

export type DiagnosticRun = {
  id: number;
  environment: string;
  status: string;
  overall_ok: boolean;
  started_at?: string | null;
  finished_at?: string | null;
  tests: DiagnosticTest[];
};

export type QuranSettings = {
  enabled: boolean;
  environment: string;
  client_id: string;
  client_secret_configured: boolean;
  client_secret_masked?: string | null;
  client_secret_length?: number;
  client_secret_looks_truncated?: boolean;
  schools_enabled: boolean;
  last_connection_at?: string | null;
  last_sync_at?: string | null;
  next_sync_at?: string | null;
  integration_status: string;
  last_error?: string;
  default_reciter_id?: string;
  credentials_key_configured: boolean;
  module_ready_for_schools?: boolean;
};

export type QuranReciter = {
  id: number;
  provider_reciter_id: number;
  name_en: string;
  name_ar?: string | null;
  style?: string | null;
  qirat?: string | null;
  beta: boolean;
  enabled_listening: boolean;
  enabled_sync_memorisation: boolean;
  is_default: boolean;
  priority_candidate: boolean;
  last_verified_at?: string | null;
  coverage?: {
    surahs_available: number;
    surahs_with_audio: number;
    verses_with_timing: number;
    verses_with_complete_word_timing: number;
    verses_expected: number;
    timing_coverage_pct: number;
    word_timing_complete_all_114: boolean;
    audio_available: boolean;
    last_audit_at?: string | null;
    last_audit_status: string;
  };
};

export const quranApi = {
  status: () => quranFetch<Record<string, unknown>>("/status"),
  overview: () => quranFetch<Record<string, unknown>>("/admin/overview"),
  monitoring: () => quranFetch<Record<string, unknown>>("/admin/monitoring"),
  getSettings: () => quranFetch<QuranSettings>("/admin/settings"),
  putSettings: (body: Record<string, unknown>) =>
    quranFetch<QuranSettings>("/admin/settings", { method: "PUT", body: JSON.stringify(body) }),
  testConnection: () => quranFetch<DiagnosticRun>("/admin/test-connection", { method: "POST" }),
  runDiagnostics: () => quranFetch<DiagnosticRun>("/admin/diagnostics", { method: "POST" }),
  latestDiagnostics: () => quranFetch<{ run: DiagnosticRun | null }>("/admin/diagnostics/latest"),
  syncContent: () => quranFetch<Record<string, unknown>>("/admin/sync", { method: "POST" }),
  syncStatus: () => quranFetch<Record<string, unknown>>("/admin/sync/status"),
  discoverReciters: () => quranFetch<{ reciters: QuranReciter[]; count: number }>("/admin/reciters/discover", { method: "POST" }),
  listReciters: () => quranFetch<{ reciters: QuranReciter[] }>("/admin/reciters"),
  patchReciter: (id: number, body: Record<string, unknown>) =>
    quranFetch<{ reciter: QuranReciter }>(`/admin/reciters/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  startCoverageAudit: (body?: { priority_only?: boolean; reciter_ids?: number[] }) =>
    quranFetch<{ job: Record<string, unknown> }>("/admin/coverage-audit", {
      method: "POST",
      body: JSON.stringify(body || { priority_only: true }),
    }),
  getJob: (id: number) => quranFetch<{ job: Record<string, unknown> }>(`/admin/jobs/${id}`),
  pauseJob: (id: number) => quranFetch<{ job: Record<string, unknown> }>(`/admin/jobs/${id}/pause`, { method: "POST" }),
  resumeJob: (id: number) => quranFetch<{ job: Record<string, unknown> }>(`/admin/jobs/${id}/resume`, { method: "POST" }),
  cancelJob: (id: number) => quranFetch<{ job: Record<string, unknown> }>(`/admin/jobs/${id}/cancel`, { method: "POST" }),
  libraryStats: () =>
    quranFetch<{ environment: string; chapters: number; verses: number; words: number; ready: boolean }>(
      "/admin/library/stats",
    ),
  libraryChapters: () =>
    quranFetch<{ chapters: QuranChapter[]; count: number }>("/admin/library/chapters"),
  libraryChapter: (n: number) =>
    quranFetch<{ chapter: QuranChapter & { verses: Array<Record<string, unknown>> } }>(
      `/admin/library/chapters/${n}`,
    ),
  playerChapter: (n: number, reciterId?: number) =>
    quranFetch<Record<string, unknown>>(
      `/admin/player/chapter/${n}${reciterId ? `?reciter_id=${reciterId}` : ""}`,
    ),
  school: {
    status: (organisationId?: number) =>
      quranFetch<Record<string, unknown>>(
        `/school/status${organisationId ? `?organisation_id=${organisationId}` : ""}`,
      ),
    chapters: () => quranFetch<{ chapters: QuranChapter[]; count: number }>("/school/chapters"),
    chapter: (n: number) =>
      quranFetch<{ chapter: QuranChapter & { verses: Array<Record<string, unknown>> } }>(
        `/school/chapters/${n}`,
      ),
    reciters: () => quranFetch<{ reciters: Array<Record<string, unknown>> }>("/school/reciters"),
    homeworkList: () =>
      quranFetch<{ assignments: Array<Record<string, unknown>> }>("/school/homework"),
    createHomework: (body: Record<string, unknown>) =>
      quranFetch<Record<string, unknown>>("/school/homework", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getHomework: (id: number) =>
      quranFetch<Record<string, unknown>>(`/school/homework/${id}`),
    monitor: (id: number) =>
      quranFetch<{
        assignment: Record<string, unknown>;
        students: Array<Record<string, unknown>>;
      }>(`/school/homework/${id}/monitor`),
    assess: (sessionId: number, body: Record<string, unknown>) =>
      quranFetch<Record<string, unknown>>(`/school/sessions/${sessionId}/assess`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },
  student: {
    mine: () =>
      quranFetch<{ assignments: Array<Record<string, unknown>>; read_only: boolean }>(
        "/student/homework",
      ),
    get: (id: number) => quranFetch<Record<string, unknown>>(`/student/homework/${id}`),
    startSession: (assignmentId: number) =>
      quranFetch<{ session: Record<string, unknown> }>(`/student/homework/${assignmentId}/session`, {
        method: "POST",
      }),
    setStep: (sessionId: number, body: { step: string; hide_text?: boolean }) =>
      quranFetch<{ session: Record<string, unknown> }>(`/student/sessions/${sessionId}/step`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    uploadRecording: async (sessionId: number, blob: Blob, durationMs?: number) => {
      const t = getAccessToken();
      const fd = new FormData();
      fd.append("file", blob, "recording.webm");
      if (durationMs != null) fd.append("duration_ms", String(Math.round(durationMs)));
      const res = await fetch(`${API_BASE}/modules/quran/student/sessions/${sessionId}/recording`, {
        method: "POST",
        headers: t ? { Authorization: `Bearer ${t}` } : {},
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = (data as { detail?: string }).detail || `HTTP ${res.status}`;
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      return data as Record<string, unknown>;
    },
    submit: (sessionId: number) =>
      quranFetch<Record<string, unknown>>(`/student/sessions/${sessionId}/submit`, {
        method: "POST",
      }),
    recordingAudioUrl: (recordingId: number) =>
      `${API_BASE}/modules/quran/recordings/${recordingId}/audio`,
  },
  me: {
    status: () => quranFetch<Record<string, unknown>>("/me/status"),
    getProgramme: () => quranFetch<{ programme: Record<string, unknown> | null }>("/me/programme"),
    putProgramme: (body: Record<string, unknown>) =>
      quranFetch<{ programme: Record<string, unknown> }>("/me/programme", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    previewProgramme: (body: Record<string, unknown>) =>
      quranFetch<{ preview: Record<string, unknown> }>("/me/programme/preview", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    pause: () => quranFetch<Record<string, unknown>>("/me/programme/pause", { method: "POST" }),
    resume: () => quranFetch<Record<string, unknown>>("/me/programme/resume", { method: "POST" }),
    adjust: (body: Record<string, unknown>) =>
      quranFetch<Record<string, unknown>>("/me/programme/adjust", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    today: () => quranFetch<Record<string, unknown>>("/me/today"),
    revision: () => quranFetch<Record<string, unknown>>("/me/revision"),
    progress: () => quranFetch<Record<string, unknown>>("/me/progress"),
    startSession: () => quranFetch<Record<string, unknown>>("/me/sessions/start", { method: "POST" }),
    nextLesson: () => quranFetch<Record<string, unknown>>("/me/sessions/next", { method: "POST" }),
    getSession: (id: number) => quranFetch<Record<string, unknown>>(`/me/sessions/${id}`),
    setStep: (id: number, body: { step: string; hide_text?: boolean }) =>
      quranFetch<Record<string, unknown>>(`/me/sessions/${id}/step`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    uploadRecording: async (sessionId: number, blob: Blob, durationMs?: number) => {
      const t = getAccessToken();
      const fd = new FormData();
      fd.append("file", blob, "recording.webm");
      if (durationMs != null) fd.append("duration_ms", String(Math.round(durationMs)));
      const res = await fetch(`${API_BASE}/modules/quran/me/sessions/${sessionId}/recording`, {
        method: "POST",
        headers: t ? { Authorization: `Bearer ${t}` } : {},
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = (data as { detail?: string }).detail || `HTTP ${res.status}`;
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      return data as Record<string, unknown>;
    },
    selfAssess: (id: number, result: string) =>
      quranFetch<Record<string, unknown>>(`/me/sessions/${id}/self-assess`, {
        method: "POST",
        body: JSON.stringify({ result }),
      }),
    chapters: () => quranFetch<{ chapters: QuranChapter[] }>("/me/library/chapters"),
    reciters: () => quranFetch<{ reciters: Array<Record<string, unknown>> }>("/me/reciters"),
    playerChapter: (n: number, reciterId?: number) =>
      quranFetch<Record<string, unknown>>(
        `/me/player/chapter/${n}${reciterId ? `?reciter_id=${reciterId}` : ""}`,
      ),
  },
  getMemorisationDefaults: () => quranFetch<Record<string, unknown>>("/admin/memorisation-defaults"),
  putMemorisationDefaults: (body: Record<string, unknown>) =>
    quranFetch<Record<string, unknown>>("/admin/memorisation-defaults", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  parent: {
    children: () =>
      quranFetch<{ children: Array<Record<string, unknown>>; read_only: boolean }>("/parent/children"),
    homework: (studentId: number) =>
      quranFetch<{ assignments: Array<Record<string, unknown>> }>(
        `/parent/children/${studentId}/homework`,
      ),
    homeworkDetail: (studentId: number, assignmentId: number) =>
      quranFetch<Record<string, unknown>>(`/parent/children/${studentId}/homework/${assignmentId}`),
    progress: (studentId: number) =>
      quranFetch<Record<string, unknown>>(`/parent/children/${studentId}/progress`),
    revision: (studentId: number) =>
      quranFetch<Record<string, unknown>>(`/parent/children/${studentId}/revision`),
    assessments: (studentId: number) =>
      quranFetch<{ assessments: Array<Record<string, unknown>> }>(
        `/parent/children/${studentId}/assessments`,
      ),
  },
};

export type QuranChapter = {
  id: number;
  provider_id: number;
  chapter_number: number;
  name_arabic: string;
  name_simple: string;
  name_complex?: string | null;
  revelation_place?: string | null;
  verses_count: number;
  bismillah_pre: boolean;
};
