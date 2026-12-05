const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

async function ssFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/modules/self_study${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(detail || `Self Study API ${res.status}`);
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
    }>("/assessment/answer", {
      method: "POST",
      body: JSON.stringify({ session_token, question_id, selected_option_id }),
    }),
  result: (session_token: string) =>
    ssFetch<{ result: Record<string, unknown>; claim_token?: string; cta?: Record<string, string> }>(
      `/assessment/result?session_token=${encodeURIComponent(session_token)}`,
    ),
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
