import { api } from "./client";

export type SelfStudyPublicStatus = {
  module_enabled: boolean;
  public_assessment_enabled: boolean;
};

export type SelfStudyMe = {
  learner: {
    id: number;
    display_name: string;
    age_band?: string | null;
    age_years?: number | null;
    learner_kind?: string | null;
  } | null;
  entitlements: {
    has_active_subscription?: boolean;
    arabic_access?: boolean;
    quran_access?: boolean;
  } | null;
};

export type SelfStudyToday = {
  date: string;
  is_study_day: boolean;
  session_minutes?: number | null;
  empty_reason: string | null;
  primary: {
    id: number;
    session_kind: string;
    status: string;
    lesson_id: number | null;
    estimated_minutes: number;
    why: string | null;
    why_ar: string | null;
    activities: Array<{ lesson_id?: number; title?: string | null }>;
    action: "start" | "continue";
  } | null;
  next_session: {
    scheduled_on: string;
    estimated_minutes: number;
    why: string | null;
  } | null;
};

export type SelfStudyRunner = {
  session_id: number;
  status: string;
  step_index: number;
  total_steps: number;
  current_step?: {
    key: string;
    kind?: string;
    title?: string;
    lesson_id?: number;
    page_id?: string | number;
    activity_id?: number;
  } | null;
  steps?: Array<{
    key: string;
    kind?: string;
    title?: string;
    lesson_id?: number;
    completed?: boolean;
  }>;
};

export const selfStudyApi = {
  publicStatus: () => api<SelfStudyPublicStatus>("/modules/self_study/assessment/public-status", { auth: false }),
  me: () => api<SelfStudyMe>("/modules/self_study/learners/me"),
  contexts: () =>
    api<{
      contexts: Array<{
        kind: string;
        role?: string;
        display_name?: string;
        entitlements?: { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean };
      }>;
    }>("/modules/self_study/contexts"),
  today: (learnerId: number) => api<SelfStudyToday>(`/modules/self_study/learners/${learnerId}/today`),
  runner: (sessionId: number) => api<SelfStudyRunner>(`/modules/self_study/sessions/${sessionId}/runner`),
  saveProgress: (sessionId: number, body: { continue_position: Record<string, unknown>; status?: string }) =>
    api(`/modules/self_study/sessions/${sessionId}/progress`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  completeStep: (
    sessionId: number,
    body: { step_key: string; activity_score?: Record<string, unknown>; answers?: Record<string, unknown> },
  ) =>
    api<{ session_complete?: boolean }>(`/modules/self_study/sessions/${sessionId}/steps/complete`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  completeSession: (sessionId: number, body?: { continue_position?: Record<string, unknown> }) =>
    api(`/modules/self_study/sessions/${sessionId}/complete`, {
      method: "POST",
      body: JSON.stringify(body || {}),
    }),
};
