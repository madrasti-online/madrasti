import { api } from "./client";

const BASE = "/modules/quran";

/** Hub Quran study base — WebView loads this for player/session/talqeen Repeat. */
export const HUB_QURAN_BASE = "https://madrasti.online/study/quran";

/** Prefer dashboard embed for personal memorisation (has left menu + echo Repeat). */
export const HUB_QURAN_DASHBOARD = "https://madrasti.online/dashboard/quran";

export const quranApi = {
  meStatus: () => api<Record<string, unknown>>(`${BASE}/me/status`),
  meToday: () => api<Record<string, unknown>>(`${BASE}/me/today`),
  meProgress: () => api<Record<string, unknown>>(`${BASE}/me/progress`),
  meProgramme: () => api<{ programme: Record<string, unknown> | null }>(`${BASE}/me/programme`),
  studentHomework: () =>
    api<{ assignments: Array<Record<string, unknown>>; read_only: boolean }>(
      `${BASE}/student/homework`,
    ),
  parentChildren: () =>
    api<{ children: Array<Record<string, unknown>>; read_only: boolean }>(`${BASE}/parent/children`),
  parentHomework: (studentId: number) =>
    api<{ assignments: Array<Record<string, unknown>> }>(
      `${BASE}/parent/children/${studentId}/homework`,
    ),
  parentProgress: (studentId: number) =>
    api<Record<string, unknown>>(`${BASE}/parent/children/${studentId}/progress`),
  parentAssessments: (studentId: number) =>
    api<{ assessments: Array<Record<string, unknown>> }>(
      `${BASE}/parent/children/${studentId}/assessments`,
    ),
};
