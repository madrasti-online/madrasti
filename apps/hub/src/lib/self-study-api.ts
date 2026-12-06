const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

export type SelfStudyApiError = Error & {
  field?: string;
  code?: string;
  messageEn?: string;
  messageAr?: string;
  status?: number;
};

function parseDetail(raw: string): {
  message: string;
  field?: string;
  code?: string;
  messageEn?: string;
  messageAr?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { message: "Request failed" };
  try {
    const data = JSON.parse(trimmed) as {
      detail?:
        | string
        | {
            code?: string;
            field?: string;
            message?: string;
            message_en?: string;
            message_ar?: string;
          };
    };
    const detail = data.detail;
    if (typeof detail === "string") {
      const missing = detail.match(/Missing required field:\s*([a-z0-9_]+)/i);
      if (missing) {
        return {
          message: detail,
          field: missing[1],
          code: "missing_field",
          messageEn: detail,
        };
      }
      return { message: detail, messageEn: detail };
    }
    if (detail && typeof detail === "object") {
      const messageEn = detail.message_en || detail.message || "Please check this field";
      const messageAr = detail.message_ar || messageEn;
      return {
        message: messageEn,
        field: detail.field,
        code: detail.code,
        messageEn,
        messageAr,
      };
    }
  } catch {
    /* plain text */
  }
  return { message: trimmed, messageEn: trimmed };
}

async function ssFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init?.headers as Record<string, string> | undefined) || {}),
  };
  try {
    const token = typeof window !== "undefined" ? window.localStorage.getItem("madrasti.api.access") : null;
    if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* ignore */
  }
  const res = await fetch(`${API_BASE}/modules/self_study${path}`, {
    ...init,
    headers,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const parsed = parseDetail(detail);
    const err = new Error(parsed.message) as SelfStudyApiError;
    err.status = res.status;
    err.field = parsed.field;
    err.code = parsed.code;
    err.messageEn = parsed.messageEn;
    err.messageAr = parsed.messageAr;
    throw err;
  }
  return res.json() as Promise<T>;
}

export type SelfStudyPublicStatus = {
  module_enabled: boolean;
  public_assessment_enabled: boolean;
  questionnaire?: { version: string };
};

export type ArabicPlanInput = {
  goals: string[];
  study_days: string[];
  session_minutes: number;
  start_on?: string | null;
  reminder_time?: string | null;
};

export type ArabicSessionRow = {
  id: number;
  scheduled_on: string;
  session_kind: string;
  status: string;
  lesson_id: number | null;
  titles: string[];
  skills: string[];
  minutes: number | null;
};

export type ArabicPlanPreview = {
  starting_level: unknown;
  goals: string[];
  skills_included: string[];
  skills_attention: string[];
  objectives_ar: (string | null)[];
  study_days: string[];
  session_minutes: number;
  weekly_minutes: number;
  start_on: string;
  item_count: number;
  path: Array<{ skill: string; lessons: number; minutes: number }>;
  items: Array<{ lesson_id: number | null; title: string | null; skill_id: string | null; estimated_minutes: number | null }>;
  first_four_weeks: Array<{
    date: string;
    weekday: string;
    session_kind: string;
    titles?: (string | null)[];
    skills?: (string | null)[];
    title_en?: string;
    title_ar?: string;
  }>;
  lesson_sessions: number;
  milestones: Array<{ date: string; session_kind: string; title_en?: string; title_ar?: string }>;
  sufficient_content: boolean;
  limitation: { en: string; ar: string } | null;
};

export type ArabicPlanOverview = {
  learner_id: number;
  entitled: boolean;
  placement: {
    has_result: boolean;
    starting_level: unknown;
    strengths: string[];
    weak: string[];
    limited: string[];
    recommended_goals: string[];
  };
  plan: {
    goals: string[];
    study_days: string[];
    session_minutes: number;
    start_on: string | null;
    reminder_time: string | null;
    paused: boolean;
  } | null;
  state: "none" | "active" | "paused" | "waiting_content";
  curriculum: { id: number; version: number; status: string; item_count: number; locked_count?: number } | null;
  skills_progress: Array<{ skill: string; planned: number; completed: number }>;
  upcoming: ArabicSessionRow[];
  week: ArabicSessionRow[];
  completed_sessions: number;
  missed_count: number;
  today: string;
  sessions_created?: number;
};


export const selfStudyApi = {
  publicStatus: () => ssFetch<SelfStudyPublicStatus>("/assessment/public-status"),
  start: (subject: "arabic" | "quran" | "both" = "arabic") =>
    ssFetch<{
      session_token: string;
      status: string;
      screen: Record<string, unknown> | null;
      phase?: string;
    }>("/assessment/start", { method: "POST", body: JSON.stringify({ subject }) }),
  answerQuestionnaire: (session_token: string, screen_id: string, answers: Record<string, unknown>) =>
    ssFetch<{
      status: string;
      phase: string;
      screen: Record<string, unknown> | null;
      question: Record<string, unknown> | null;
      result?: Record<string, unknown>;
      claim_token?: string;
      reference_code?: string;
    }>("/assessment/questionnaire/answer", {
      method: "POST",
      body: JSON.stringify({ session_token, screen_id, answers }),
    }),
  answerAssessment: (session_token: string, question_id: string, selected_option_id: string | null) =>
    ssFetch<{
      status: string;
      phase: string;
      question: Record<string, unknown> | null;
      result?: Record<string, unknown> | null;
      claim_token?: string;
      reference_code?: string;
    }>("/assessment/answer", {
      method: "POST",
      body: JSON.stringify({ session_token, question_id, selected_option_id }),
    }),
  mine: () =>
    ssFetch<{
      session: {
        session_token: string;
        status: string;
        subject: string;
        reference_code: string | null;
        has_result: boolean;
        learner_id: number | null;
        created_at: string | null;
      } | null;
    }>("/assessment/mine"),
  result: (session_token: string) =>
    ssFetch<{
      result: Record<string, unknown>;
      claim_token?: string;
      reference_code?: string;
      cta?: Record<string, string>;
    }>(`/assessment/result?session_token=${encodeURIComponent(session_token)}`),
  emailReport: (session_token: string, email: string, lang: string = "en") =>
    ssFetch<{
      ok: boolean;
      email: string;
      reference_code?: string | null;
      report_sent: boolean;
      saved_to_followup: boolean;
      channel?: string;
    }>("/assessment/email-report", {
      method: "POST",
      body: JSON.stringify({ session_token, email, lang }),
    }),
  claim: (body: { claim_token?: string; reference_code?: string; create_adult_learner?: boolean }) =>
    ssFetch<{ ok?: boolean; learner_id?: number; status?: string }>("/assessment/claim", {
      method: "POST",
      body: JSON.stringify({ create_adult_learner: true, ...body }),
    }),
  planPreview: (session_token: string, lang: string = "en") =>
    ssFetch<{
      recommended_starting_point?: Record<string, unknown>;
      skills_included?: string[];
      skills_additional_attention?: string[];
      learning_objectives_ar?: (string | null)[];
      study_days?: { id: string; label: string }[];
      session_minutes?: number;
      first_four_weeks?: Record<string, unknown>[];
      item_count?: number;
      items_public?: {
        lesson_id?: number;
        external_id?: string;
        title?: string;
        skill_id?: string;
        selection_reason?: string;
        weight?: string;
      }[];
      limitation?: { en?: string; ar?: string } | null;
      sufficient_approved_content?: boolean;
    }>(`/assessment/plan-preview?session_token=${encodeURIComponent(session_token)}&lang=${encodeURIComponent(lang)}`, {
      method: "POST",
    }),
  me: () =>
    ssFetch<{ learner: { id: number; learner_kind?: string; age_band?: string } | null; entitlements: Record<string, unknown> | null }>(
      "/learners/me",
    ),
  lessonDone: (sessionId: number, lessonId: number) =>
    ssFetch<{ session_id: number; status: string; session_complete: boolean; next_lesson_id: number | null }>(
      `/sessions/${sessionId}/lesson-done`,
      { method: "POST", body: JSON.stringify({ lesson_id: lessonId }) },
    ),
  linkAssessment: () => ssFetch<{ learner_id: number }>("/arabic-plan/link-assessment", { method: "POST" }),
  arabicPlan: (learnerId: number) => ssFetch<ArabicPlanOverview>(`/learners/${learnerId}/arabic-plan`),
  arabicPreview: (learnerId: number, body: ArabicPlanInput, lang: string = "en") =>
    ssFetch<{ preview: ArabicPlanPreview }>(`/learners/${learnerId}/arabic-plan/preview?lang=${encodeURIComponent(lang)}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  arabicSave: (learnerId: number, body: ArabicPlanInput) =>
    ssFetch<ArabicPlanOverview>(`/learners/${learnerId}/arabic-plan`, { method: "PUT", body: JSON.stringify(body) }),
  arabicPause: (learnerId: number) =>
    ssFetch<ArabicPlanOverview>(`/learners/${learnerId}/arabic-plan/pause`, { method: "POST" }),
  arabicResume: (learnerId: number) =>
    ssFetch<ArabicPlanOverview>(`/learners/${learnerId}/arabic-plan/resume`, { method: "POST" }),
  rescheduleMissed: (learnerId: number) =>
    ssFetch<{ rescheduled: number }>(`/learners/${learnerId}/sessions/reschedule-missed`, { method: "POST" }),
  today: (learnerId: number) =>
    ssFetch<{
      date: string;
      is_study_day: boolean;
      session_minutes: number | null;
      empty_reason: string | null;
      primary: {
        id: number;
        scheduled_on: string;
        session_kind: string;
        lesson_id: number | null;
        estimated_minutes: number;
        why: string | null;
        why_ar: string | null;
        activities: Array<{ lesson_id?: number; title?: string | null }>;
        continue_position: { done_lesson_ids?: number[] } | null;
        action: "start" | "continue";
      } | null;
      next_session: {
        id: number;
        scheduled_on: string;
        session_kind: string;
        estimated_minutes: number;
        lesson_id: number | null;
        activities: Array<{ lesson_id?: number; title?: string | null }>;
        continue_position: { done_lesson_ids?: number[] } | null;
      } | null;
    }>(`/learners/${learnerId}/today`),
};
