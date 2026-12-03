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
    patch: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    addActivity: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}/activities`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    patchActivity: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/activities/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    putFlow: (id: number, body: { flow: Record<string, unknown>[]; pages?: Record<string, unknown>[]; change_note?: string }) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}/flow`, {
        method: "PUT",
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
    testDeepgram: () => studyFetch<Record<string, unknown>>("/providers/deepgram/test", { method: "POST", body: "{}" }),
    usage: () => studyFetch<Record<string, unknown>>("/providers/usage"),
  },
  templates: {
    list: (q?: { status?: string; category?: string }) => {
      const sp = new URLSearchParams();
      if (q?.status) sp.set("status", q.status);
      if (q?.category) sp.set("category", q.category);
      const s = sp.toString();
      return studyFetch<Record<string, unknown>[]>(`/templates${s ? `?${s}` : ""}`);
    },
    seed: () =>
      studyFetch<{ created: number; updated: number; total: number }>("/templates/seed", {
        method: "POST",
        body: "{}",
      }),
    patch: (uid: string, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/templates/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
  },
  vocabulary: {
    list: (q?: { q?: string; category?: string; age_band?: string; status?: string }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.category) sp.set("category", q.category);
      if (q?.age_band) sp.set("age_band", q.age_band);
      if (q?.status) sp.set("status", q.status);
      const s = sp.toString();
      return studyFetch<Record<string, unknown>[]>(`/vocabulary${s ? `?${s}` : ""}`);
    },
    create: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/vocabulary", { method: "POST", body: JSON.stringify(body) }),
    setStatus: (id: number, status: string) =>
      studyFetch<Record<string, unknown>>(`/vocabulary/${id}/status`, {
        method: "POST",
        body: JSON.stringify({ status }),
      }),
  },
  import: {
    templateSeed: (pack_path?: string) =>
      studyFetch<Record<string, unknown>>(
        `/import/template-seed${pack_path ? `?pack_path=${encodeURIComponent(pack_path)}` : ""}`,
        { method: "POST", body: "{}" },
      ),
    visualTeaching: (pack_path?: string) =>
      studyFetch<Record<string, unknown>>(
        `/import/visual-teaching${pack_path ? `?pack_path=${encodeURIComponent(pack_path)}` : ""}`,
        { method: "POST", body: "{}" },
      ),
  },
  visualTemplates: {
    list: (status?: string) =>
      studyFetch<Record<string, unknown>[]>(
        `/visual-templates${status ? `?status=${encodeURIComponent(status)}` : ""}`,
      ),
    seed: () =>
      studyFetch<{ created: number; updated: number; total: number }>("/visual-templates/seed", {
        method: "POST",
        body: "{}",
      }),
  },
  grammarRoles: () => studyFetch<Record<string, unknown>>("/grammar-roles"),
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
  assets: {
    categories: () => studyFetch<{ categories: string[] }>("/assets/categories"),
    stats: () => studyFetch<Record<string, unknown>>("/assets/meta/stats"),
    list: (q?: {
      q?: string;
      category?: string;
      kind?: string;
      status?: string;
      character_id?: number;
      limit?: number;
      offset?: number;
    }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.category) sp.set("category", q.category);
      if (q?.kind) sp.set("kind", q.kind);
      if (q?.status) sp.set("status", q.status);
      if (q?.character_id) sp.set("character_id", String(q.character_id));
      if (q?.limit) sp.set("limit", String(q.limit));
      if (q?.offset) sp.set("offset", String(q.offset));
      const s = sp.toString();
      return studyFetch<{ total: number; items: Record<string, unknown>[] }>(`/assets${s ? `?${s}` : ""}`);
    },
    get: (id: number) => studyFetch<Record<string, unknown>>(`/assets/${id}`),
    importFluent: (body: { limit?: number; categories?: string[] }) =>
      studyFetch<Record<string, unknown>>("/assets/import/fluent", { method: "POST", body: JSON.stringify(body) }),
    importKenney: () =>
      studyFetch<Record<string, unknown>>("/assets/import/kenney", { method: "POST", body: "{}" }),
    patch: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/assets/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  },
  characters: {
    list: (status?: string) =>
      studyFetch<Record<string, unknown>[]>(`/characters${status ? `?status=${encodeURIComponent(status)}` : ""}`),
    seed: () => studyFetch<{ created: number; total_defined: number }>("/characters/seed", { method: "POST", body: "{}" }),
    estimateMasters: (views = "front") =>
      studyFetch<Record<string, unknown>>(`/characters/estimate-masters?views=${encodeURIComponent(views)}`),
    generateMasters: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/characters/generate-masters", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    approve: (id: number) =>
      studyFetch<Record<string, unknown>>(`/characters/${id}/approve`, { method: "POST", body: "{}" }),
    generatePoses: (id: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/characters/${id}/generate-poses`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    profiles: (mode: string = "auto", character_ids?: string) => {
      const sp = new URLSearchParams({ mode });
      if (character_ids) sp.set("character_ids", character_ids);
      return studyFetch<{ characters: Record<string, unknown>[]; mode: string }>(
        `/characters/profiles-for-generation?${sp}`,
      );
    },
  },
  attempts: {
    save: (body: Record<string, unknown>) =>
      studyFetch<{ ok: boolean; id: number }>("/attempts", { method: "POST", body: JSON.stringify(body) }),
  },
  progress: {
    save: (body: Record<string, unknown>) =>
      studyFetch<{ ok: boolean }>("/progress", { method: "POST", body: JSON.stringify(body) }),
    mine: (lesson_id?: number) =>
      studyFetch<Record<string, unknown>[]>(
        `/progress/mine${lesson_id != null ? `?lesson_id=${lesson_id}` : ""}`,
      ),
  },
  school: {
    status: (organisation_id?: number) => {
      const sp = new URLSearchParams();
      if (organisation_id) sp.set("organisation_id", String(organisation_id));
      const s = sp.toString();
      return studyFetch<Record<string, unknown>>(`/school/status${s ? `?${s}` : ""}`);
    },
    library: (q?: { q?: string; category?: string; age_band?: string; difficulty?: string; activity_type?: string }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.category) sp.set("category", q.category);
      if (q?.age_band) sp.set("age_band", q.age_band);
      if (q?.difficulty) sp.set("difficulty", q.difficulty);
      if (q?.activity_type) sp.set("activity_type", q.activity_type);
      const s = sp.toString();
      return studyFetch<{ items: Record<string, unknown>[]; mode?: string }>(`/school/library${s ? `?${s}` : ""}`);
    },
    games: (q?: { q?: string; activity_type?: string }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.activity_type) sp.set("activity_type", q.activity_type);
      const s = sp.toString();
      return studyFetch<{ items: Record<string, unknown>[]; mode?: string }>(`/school/games${s ? `?${s}` : ""}`);
    },
    libraryLesson: (id: number) => studyFetch<Record<string, unknown>>(`/school/library/${id}`),
    curricula: () => studyFetch<Record<string, unknown>[]>("/school/curricula"),
    createCurriculum: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/school/curricula", { method: "POST", body: JSON.stringify(body) }),
    createHomework: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/school/homework", { method: "POST", body: JSON.stringify(body) }),
    homeworkList: () => studyFetch<Record<string, unknown>[]>("/school/homework"),
    homeworkGet: (id: number) => studyFetch<Record<string, unknown>>(`/school/homework/${id}`),
    monitor: (id: number) => studyFetch<Record<string, unknown>>(`/school/homework/${id}/monitor`),
    mine: () => studyFetch<Record<string, unknown>[]>("/school/homework/mine"),
    itemProgress: (assignmentId: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/school/homework/${assignmentId}/item-progress`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
  },
  admin: {
    monitoring: () => studyFetch<Record<string, unknown>>("/admin/monitoring"),
    expiryReminders: () =>
      studyFetch<{ sent: Record<string, unknown>[] }>("/admin/expiry-reminders", { method: "POST", body: "{}" }),
  },
};
