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
};
