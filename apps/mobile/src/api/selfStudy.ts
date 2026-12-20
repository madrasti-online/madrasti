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
    continue_position?: {
      completed_step_keys?: string[];
      step_index?: number;
      play_index?: number;
    } | null;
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

/** Unfinished lesson: percent and minutes left from the saved position. 0% is a real start, not a sample. */
export function unfinishedLessonProgress(primary: SelfStudyToday["primary"]): { pct: number; minsLeft: number } | null {
  if (!primary?.lesson_id || primary.status === "completed") return null;
  const cont = primary.continue_position || {};
  const doneKeys = Array.isArray(cont.completed_step_keys) ? cont.completed_step_keys.length : 0;
  const index = typeof cont.step_index === "number" ? cont.step_index : typeof cont.play_index === "number" ? cont.play_index : doneKeys;
  const done = Math.max(0, doneKeys, index);
  const total = Math.max(primary.activities?.length || 0, done, 1);
  const pct = Math.min(99, Math.round((done / total) * 100));
  const mins = Math.max(1, primary.estimated_minutes || 1);
  return { pct, minsLeft: Math.max(1, Math.ceil(mins * (1 - pct / 100))) };
}

export type SelfStudyHomeProgress = {
  done: number;
  total: number;
  streak_days: number;
  minutes_measured: boolean;
  skills: { key: string; label: string; pct: number }[];
  weak_skills: string[];
  placement_level: string | null;
  placement_note: string | null;
  monthly_done: boolean;
  monthly_note: string | null;
  quran: {
    practised: number;
    self_reported: number;
    verified: number;
    surah: string;
    target_verses: number;
    recent: string;
  } | null;
};

export const selfStudyApi = {
  publicStatus: () => api<SelfStudyPublicStatus>("/modules/self_study/assessment/public-status", { auth: false }),
  me: () => api<SelfStudyMe>("/modules/self_study/learners/me"),
  createLearner: (body: { display_name: string; learner_kind: "adult" | "child"; parental_consent?: boolean }) =>
    api("/modules/self_study/learners", { method: "POST", body: JSON.stringify(body) }),
  parentWeeklyReport: (learnerId: number) =>
    api<{ arabic?: Record<string, unknown> | null; quran?: Record<string, unknown> | null }>(
      `/modules/self_study/parent/children/${learnerId}/weekly-report`,
    ),
  parentChildren: () =>
    api<{
      children: Array<{
        learner: { id: number; user_id?: number | null; family_child_id?: number | null; display_name: string };
        entitlements?: { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean } | null;
      }>;
    }>("/modules/self_study/parent/children"),
  createChildLearner: (body: {
    child_user_id: number;
    display_name: string;
    parental_consent: boolean;
    preferred_language?: string;
  }) => api("/modules/self_study/learners/child", { method: "POST", body: JSON.stringify(body) }),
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
  arabicPlan: (learnerId: number) =>
    api<{
      state?: string;
      placement?: { level?: string | null } | null;
      plan?: { paused?: boolean } | null;
      completed_sessions?: number;
      upcoming?: Array<{
        id: number;
        scheduled_on: string;
        session_kind: string;
        status: string;
        lesson_id: number | null;
        titles: string[];
        minutes?: number | null;
      }>;
      week?: Array<{
        id: number;
        scheduled_on: string;
        session_kind: string;
        status: string;
        lesson_id: number | null;
        titles: string[];
        minutes?: number | null;
      }>;
    }>(`/modules/self_study/learners/${learnerId}/arabic-plan`),
  mistakes: (learnerId: number) =>
    api<{ items: Array<{ id: number; lesson_id?: number | null; prompt?: string | null }> }>(
      `/modules/self_study/learners/${learnerId}/mistakes`,
    ),
  dailySummary: (learnerId: number) =>
    api<{
      combined_study_minutes?: number;
      quran?: {
        bound?: boolean;
        estimated_minutes?: number;
        programme?: { goal_chapter?: number | null; session_minutes?: number | null } | null;
        today?: { sabaq?: string[]; sabqi?: string[]; manzil?: string[] } | null;
      } | null;
    }>(`/modules/self_study/learners/${learnerId}/daily-summary`),
  homeProgress: (learnerId: number) =>
    api<SelfStudyHomeProgress>(`/modules/self_study/learners/${learnerId}/home-progress`),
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
