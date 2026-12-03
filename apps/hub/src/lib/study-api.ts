import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

function headers(json = true): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h["Content-Type"] = "application/json";
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

async function studyFetch<T>(path: string, init?: RequestInit & { json?: boolean }): Promise<T> {
  const { json = true, ...rest } = init || {};
  const res = await fetch(`${API_BASE}/modules/study${path}`, {
    ...rest,
    headers: { ...headers(json && !(rest.body instanceof FormData)), ...(rest.headers || {}) },
  });
  if (!res.ok) {
    let detail = `Study API ${res.status}`;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") detail = data.detail;
      else if (data.detail?.message) detail = data.detail.message;
      else detail = JSON.stringify(data.detail || data);
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const studyApi = {
  status: () => studyFetch<Record<string, unknown>>("/status"),
  publicFlag: () => studyFetch<{ module_enabled: boolean; school_surfaces_enabled: boolean }>("/meta/public-flag", { headers: {} }),
  curriculum: {
    list: (q?: { age_band?: string; status?: string }) => {
      const sp = new URLSearchParams();
      if (q?.age_band) sp.set("age_band", q.age_band);
      if (q?.status) sp.set("status", q.status);
      const s = sp.toString();
      return studyFetch<Record<string, unknown>[]>(`/curriculum${s ? `?${s}` : ""}`);
    },
    create: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/curriculum", { method: "POST", body: JSON.stringify(body) }),
    patch: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/curriculum/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    status: (id: number, status: string) =>
      studyFetch<Record<string, unknown>>(`/curriculum/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
  },
  lessons: {
    list: (q?: { status?: string; age_band?: string }) => {
      const sp = new URLSearchParams();
      if (q?.status) sp.set("status", q.status);
      if (q?.age_band) sp.set("age_band", q.age_band);
      const s = sp.toString();
      return studyFetch<Record<string, unknown>[]>(`/lessons${s ? `?${s}` : ""}`);
    },
    get: (id: number) => studyFetch<Record<string, unknown>>(`/lessons/${id}`),
    create: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/lessons", { method: "POST", body: JSON.stringify(body) }),
    setStatus: (id: number, status: string, change_note?: string) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ status, change_note }),
      }),
    addActivity: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}/activities`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    exportJson: (id: number) => studyFetch<Record<string, unknown>>(`/lessons/${id}/export.json`),
  },
  duplicates: {
    check: (text: string, source_type?: string) =>
      studyFetch<{ matches: Record<string, unknown>[]; has_duplicates: boolean; threshold: number }>(
        "/duplicates/check",
        { method: "POST", body: JSON.stringify({ text, source_type }) },
      ),
  },
  providers: {
    settings: () => studyFetch<Record<string, unknown>>("/providers/settings"),
    save: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/providers/settings", { method: "POST", body: JSON.stringify(body) }),
    testDeepseek: () => studyFetch<Record<string, unknown>>("/providers/deepseek/test", { method: "POST", body: "{}" }),
    testRecraft: () => studyFetch<Record<string, unknown>>("/providers/recraft/test", { method: "POST", body: "{}" }),
    usage: () => studyFetch<Record<string, unknown>>("/providers/usage"),
  },
  jobs: {
    list: () => studyFetch<Record<string, unknown>[]>("/jobs"),
    get: (id: number) => studyFetch<Record<string, unknown>>(`/jobs/${id}`),
    estimate: (body: Record<string, unknown>) =>
      studyFetch<{
        estimate: Record<string, unknown>;
        prompts: Record<string, unknown>;
        budget_usd?: number;
        spent_usd?: number;
        remaining_usd?: number;
        paid_generation_enabled?: boolean;
      }>("/jobs/estimate", { method: "POST", body: JSON.stringify(body) }),
    enqueue: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/jobs", { method: "POST", body: JSON.stringify(body) }),
    retryStep: (id: number, step_key: string) =>
      studyFetch<Record<string, unknown>>(`/jobs/${id}/retry-step`, {
        method: "POST",
        body: JSON.stringify({ step_key }),
      }),
    action: (id: number, action: "pause" | "resume" | "cancel" | "retry") =>
      studyFetch<Record<string, unknown>>(`/jobs/${id}/${action}`, { method: "POST", body: "{}" }),
  },
  h5p: {
    upload: async (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return studyFetch<Record<string, unknown>>("/h5p/upload", { method: "POST", body: form, json: false });
    },
    list: () => studyFetch<Record<string, unknown>[]>("/h5p/packages"),
    demoLesson: () =>
      studyFetch<{ id: number; slug: string; samples: string[] }>("/h5p/demo-lesson"),
  },
  attempts: {
    save: (body: Record<string, unknown>) =>
      studyFetch<{ ok: boolean; id: number }>("/attempts", { method: "POST", body: JSON.stringify(body) }),
  },
  progress: {
    save: (body: Record<string, unknown>) =>
      studyFetch<{ ok: boolean }>("/progress", { method: "POST", body: JSON.stringify(body) }),
    mine: () => studyFetch<Record<string, unknown>[]>("/progress/mine"),
  },
};
