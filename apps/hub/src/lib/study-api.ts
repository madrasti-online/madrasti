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
  navCounts: () =>
    studyFetch<{
      lessons_total: number;
      mad_ar: number;
      draft: number;
      review: number;
      approved: number;
      published: number;
      queue: number;
      quality_open: number;
    }>("/studio/nav-counts"),
  publicFlag: () => studyFetch<{ module_enabled: boolean; school_surfaces_enabled: boolean }>("/meta/public-flag", { headers: {} }),
  library: {
    inventory: (q?: Record<string, string>) => {
      const sp = new URLSearchParams();
      if (q) {
        for (const [k, v] of Object.entries(q)) {
          if (v != null && String(v).trim()) sp.set(k, String(v));
        }
      }
      const s = sp.toString();
      return studyFetch<{ total: number; offset: number; limit: number; items: Record<string, unknown>[] }>(
        `/library/inventory${s ? `?${s}` : ""}`,
      );
    },
    importBatch: (opts?: { batch?: number; dry_run?: boolean }) => {
      const sp = new URLSearchParams({
        batch: String(opts?.batch ?? 1),
        dry_run: String(opts?.dry_run ?? true),
      });
      return studyFetch<Record<string, unknown>>(`/import/curriculum-batch?${sp}`, {
        method: "POST",
        body: "{}",
      });
    },
    recordingQueue: () => studyFetch<{ status?: string; jobs: Record<string, unknown>[] }>("/library/recording-queue"),
    recordingScripts: (opts?: { q?: string; listening_only?: boolean; lesson_id?: number; external_id?: string }) => {
      const sp = new URLSearchParams();
      if (opts?.q) sp.set("q", opts.q);
      if (opts?.listening_only) sp.set("listening_only", "true");
      if (opts?.lesson_id != null) sp.set("lesson_id", String(opts.lesson_id));
      if (opts?.external_id) sp.set("external_id", opts.external_id);
      const s = sp.toString();
      return studyFetch<{
        total: number;
        listening_count: number;
        jobs: Record<string, unknown>[];
      }>(`/library/recording-scripts${s ? `?${s}` : ""}`);
    },
    getRecordingScript: (jobId: string) =>
      studyFetch<{ job: Record<string, unknown> }>(`/library/recording-scripts/${encodeURIComponent(jobId)}`),
    patchRecordingScript: (
      jobId: string,
      body: { text: string; script_status?: string; mark_ready_to_record?: boolean },
    ) =>
      studyFetch<{
        ok: boolean;
        job_id: string;
        updated_lesson_ids: number[];
        job: Record<string, unknown>;
        note_ar?: string;
      }>(`/library/recording-scripts/${encodeURIComponent(jobId)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    attachRecordingScriptAudio: (
      jobId: string,
      body: { audio_id: number; approve_for_playback?: boolean },
    ) =>
      studyFetch<{
        ok: boolean;
        job_id: string;
        audio_id: number;
        updated_lesson_ids: number[];
        job: Record<string, unknown>;
        clip: Record<string, unknown>;
        note_ar?: string;
      }>(`/library/recording-scripts/${encodeURIComponent(jobId)}/attach-audio`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    imageQueue: () =>
      studyFetch<{
        status?: string;
        jobs: Record<string, unknown>[];
        provider?: string;
        pending_count?: number;
        estimate?: Record<string, unknown>;
      }>("/library/image-queue"),
    generateImageQueue: (body: {
      budget_approved: boolean;
      limit?: number;
      job_ids?: string[];
      required_only?: boolean;
      dry_run?: boolean;
    }) =>
      studyFetch<Record<string, unknown>>("/library/image-queue/generate", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    setApprovals: async (
      id: number,
      body: { linguistic_approved?: boolean; educational_approved?: boolean },
    ): Promise<Record<string, unknown>> => {
      const sp = new URLSearchParams();
      if (body.linguistic_approved != null) sp.set("linguistic_approved", String(body.linguistic_approved));
      if (body.educational_approved != null) sp.set("educational_approved", String(body.educational_approved));
      const r = await studyFetch<Record<string, unknown>>(`/lessons/${id}/approvals?${sp}`, {
        method: "PATCH",
        body: "{}",
      });
      // Both human approvals on: always move draft/review lessons to «معتمد — جاهز للنشر».
      const st = String(r.status || "");
      if (r.linguistic_approved && r.educational_approved && (st === "draft" || st === "review")) {
        try {
          const promoted = await studyApi.lessons.setStatus(id, "approved");
          return { ...r, ...promoted };
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          const askedAndDeclined =
            /^(جودة المحتوى|صور الصفحات|الصوت المطلوب|نشاط الفيديو|نشاط الإملاء)/.test(m);
          if (!askedAndDeclined && typeof window !== "undefined") {
            window.alert(`تعذّر نقل الدرس إلى «معتمد — جاهز للنشر»:\n${m}`);
          }
        }
      }
      return r;
    },
    setMediaApproval: (id: number, approved: boolean) =>
      studyFetch<Record<string, unknown>>(`/lessons/${id}/media-approval?approved=${approved}`, {
        method: "PATCH",
        body: "{}",
      }),
  },
  recorder: {
    home: () =>
      studyFetch<{
        buckets: { id: string; title_ar: string; subtitle_ar?: string; todo: number; done: number }[];
        total: number;
      }>("/recorder/home"),
    bucket: (bucketId: string, status: "todo" | "done") =>
      studyFetch<{
        bucket_id: string;
        status: string;
        todo: number;
        done: number;
        items: {
          id: string;
          text?: string;
          activity_title_ar?: string;
          card_label_ar?: string;
          text_preview?: string;
          done: boolean;
          reuse_count?: number;
        }[];
      }>(`/recorder/bucket/${encodeURIComponent(bucketId)}?status=${status}`),
    job: (jobId: string) =>
      studyFetch<{
        job: {
          id: string;
          text: string;
          activity_title_ar?: string;
          card_label_ar?: string;
          done: boolean;
          reuse_count?: number;
          activity_titles?: string[];
          clip?: { public_url?: string; version?: number } | null;
          recording_note_ar?: string;
        };
      }>(`/recorder/jobs/${encodeURIComponent(jobId)}`),
    save: async (jobId: string, file: File) => {
      const form = new FormData();
      form.append("file", file);
      return studyFetch<{
        ok: boolean;
        clip: Record<string, unknown>;
        job: Record<string, unknown>;
      }>(`/recorder/jobs/${encodeURIComponent(jobId)}/save`, {
        method: "POST",
        body: form,
        json: false,
      });
    },
    dismiss: (jobId: string) =>
      studyFetch<{ ok: boolean; group_key: string }>(`/recorder/jobs/${encodeURIComponent(jobId)}/dismiss`, {
        method: "POST",
        body: "{}",
      }),
  },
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
    setStatus: async (id: number, status: string, change_note?: string) => {
      const call = (force: boolean) =>
        studyFetch<Record<string, unknown>>(`/lessons/${id}/status`, {
          method: "POST",
          body: JSON.stringify({ status, change_note, force }),
        });
      try {
        return await call(false);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // Soft checks (content quality, missing media/audio): the admin reviewed the lesson and may publish anyway.
        const overridable =
          (status === "published" || status === "approved") &&
          /^(جودة المحتوى|صور الصفحات|الصوت المطلوب|نشاط الفيديو|نشاط الإملاء)/.test(msg);
        if (overridable && typeof window !== "undefined") {
          const ok = window.confirm(
            `⚠ تحذير\n\n${msg}\n\nهل تريد المتابعة على أي حال؟\n(تجاوز القاعدة كمسؤول — يُسجَّل السبب في ملاحظة النسخة)`,
          );
          if (ok) return await call(true);
        }
        throw e;
      }
    },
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
  quality: {
    scan: (lesson_id?: number, persist?: boolean) => {
      const sp = new URLSearchParams();
      if (lesson_id) sp.set("lesson_id", String(lesson_id));
      if (persist != null) sp.set("persist", String(persist));
      const s = sp.toString();
      return studyFetch<{ summary: Record<string, unknown>; reports: Record<string, unknown>[]; persisted: boolean }>(
        `/quality/scan${s ? `?${s}` : ""}`,
        { method: "POST", body: "{}" },
      );
    },
    issues: (q?: { category_id?: string; severity?: string; review_status?: string; issue_code?: string; lesson_id?: number }) => {
      const sp = new URLSearchParams();
      if (q?.category_id) sp.set("category_id", q.category_id);
      if (q?.severity) sp.set("severity", q.severity);
      if (q?.review_status) sp.set("review_status", q.review_status);
      if (q?.issue_code) sp.set("issue_code", q.issue_code);
      if (q?.lesson_id) sp.set("lesson_id", String(q.lesson_id));
      const s = sp.toString();
      return studyFetch<{ total: number; items: Record<string, unknown>[] }>(`/quality/issues${s ? `?${s}` : ""}`);
    },
    review: (issue_id: number, body: { status: "approved" | "rejected" | "edited"; note?: string; edited_text?: string }) =>
      studyFetch<{ ok: boolean; issue_id: number; status: string }>(`/quality/issues/${issue_id}/review`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    checkLesson: (lesson_id: number) =>
      studyFetch<Record<string, unknown>>(`/quality/check-lesson/${lesson_id}`, { method: "POST", body: "{}" }),
  },
  providers: {
    settings: () => studyFetch<Record<string, unknown>>("/providers/settings"),
    save: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/providers/settings", { method: "POST", body: JSON.stringify(body) }),
    testDeepseek: () => studyFetch<Record<string, unknown>>("/providers/deepseek/test", { method: "POST", body: "{}" }),
    testRecraft: () => studyFetch<Record<string, unknown>>("/providers/recraft/test", { method: "POST", body: "{}" }),
    testGrok: () => studyFetch<Record<string, unknown>>("/providers/grok/test", { method: "POST", body: "{}" }),
    testDeepgram: () => studyFetch<Record<string, unknown>>("/providers/deepgram/test", { method: "POST", body: "{}" }),
    testDeepinfra: () => studyFetch<Record<string, unknown>>("/providers/deepinfra/test", { method: "POST", body: "{}" }),
    testElevenlabs: () => studyFetch<Record<string, unknown>>("/providers/elevenlabs/test", { method: "POST", body: "{}" }),
    elevenlabsVoices: () =>
      studyFetch<{
        ok?: boolean;
        count?: number;
        voices: {
          voice_id?: string;
          name?: string;
          category?: string;
          description?: string;
          preview_url?: string;
          language?: string;
          accent?: string;
          gender?: string;
          labels?: Record<string, unknown>;
        }[];
        selected_voice_id?: string | null;
        selected_voice_name?: string | null;
        note?: string;
      }>("/providers/elevenlabs/voices"),
    elevenlabsPreview: (body?: { text?: string; voice_id?: string; model?: string }) =>
      studyFetch<{
        ok: boolean;
        mime_type: string;
        audio_base64: string;
        chars: number;
        estimate_usd: number;
        model: string;
        voice_id: string;
        text: string;
        character_cost_header?: string | null;
      }>("/providers/elevenlabs/preview", { method: "POST", body: JSON.stringify(body || {}) }),
    elevenlabsSelectVoice: (body: { voice_id: string; voice_name?: string; model?: string; enable?: boolean }) =>
      studyFetch<{
        ok: boolean;
        tts_voice_id: string;
        tts_voice_name?: string | null;
        tts_model: string;
        tts_enabled: boolean;
        tts_provider: string;
        school_reads_with_tashkeel: boolean;
        note_ar?: string;
      }>("/providers/elevenlabs/select-voice", { method: "POST", body: JSON.stringify(body) }),
    usage: () => studyFetch<Record<string, unknown>>("/providers/usage"),
  },
  audioLab: {
    dataset: () =>
      studyFetch<{
        categories: Record<string, unknown>[];
        evaluation_criteria: string[];
        approval_categories: string[];
        library_categories: string[];
        chatterbox: Record<string, unknown>;
      }>("/audio-lab/dataset"),
    estimate: (text: string) =>
      studyFetch<{ chars: number; estimate_usd: number; model: string; enabled: boolean }>(
        `/audio-lab/estimate?text=${encodeURIComponent(text)}`,
      ),
    generate: (body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>("/audio-lab/generate", { method: "POST", body: JSON.stringify(body) }),
    library: (q?: { status?: string; category?: string; q?: string }) => {
      const sp = new URLSearchParams();
      if (q?.status) sp.set("status", q.status);
      if (q?.category) sp.set("category", q.category);
      if (q?.q) sp.set("q", q.q);
      const s = sp.toString();
      return studyFetch<{ items: Record<string, unknown>[]; categories: string[] }>(
        `/audio-library${s ? `?${s}` : ""}`,
      );
    },
    evaluate: (audioId: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/audio-library/${audioId}/evaluate`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    align: (audioId: number) =>
      studyFetch<Record<string, unknown>>(`/audio-library/${audioId}/align`, {
        method: "POST",
        body: "{}",
      }),
    upload: async (file: File, meta: { title_ar: string; text_vocalised: string; category?: string; purpose?: string }) => {
      const form = new FormData();
      form.append("file", file);
      const sp = new URLSearchParams({
        title_ar: meta.title_ar,
        text_vocalised: meta.text_vocalised,
        category: meta.category || "القراءة",
      });
      if (meta.purpose) sp.set("purpose", meta.purpose);
      return studyFetch<Record<string, unknown>>(`/audio-library/upload?${sp}`, {
        method: "POST",
        body: form,
        json: false,
      });
    },
  },
  reading: {
    analyze: async (args: {
      file: File;
      lesson_id: number;
      expected_vocalised: string;
      activity_id?: number;
      mime_type?: string;
      lesson_version?: number;
    }) => {
      const form = new FormData();
      form.append("file", args.file);
      form.append("lesson_id", String(args.lesson_id));
      form.append("expected_vocalised", args.expected_vocalised);
      if (args.activity_id != null) form.append("activity_id", String(args.activity_id));
      form.append("mime_type", args.mime_type || args.file.type || "audio/webm");
      form.append("lesson_version", String(args.lesson_version ?? 1));
      return studyFetch<{
        attempt_id: number;
        transcript: string;
        confidence?: number;
        comparison: Record<string, unknown>;
        words: unknown[];
        label: string;
        not_pronunciation_accuracy: boolean;
      }>("/reading/analyze", { method: "POST", body: form, json: false });
    },
    /** Send a recorded take to the teacher — stored privately, no comparison with the text. */
    submit: async (args: {
      file: File;
      lesson_id: number;
      activity_id?: number | undefined;
      lesson_version?: number | undefined;
    }) => {
      const form = new FormData();
      form.append("file", args.file);
      form.append("lesson_id", String(args.lesson_id));
      if (args.activity_id != null) form.append("activity_id", String(args.activity_id));
      form.append("lesson_version", String(args.lesson_version ?? 1));
      return studyFetch<{ ok: boolean; attempt_id: number; teacher_review_status: string }>("/reading/submit", {
        method: "POST",
        body: form,
        json: false,
      });
    },
    teacherReview: (attemptId: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(`/reading/attempts/${attemptId}/teacher-review`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    listAttempts: (lessonId: number, activityId?: number) => {
      const sp = new URLSearchParams({ lesson_id: String(lessonId) });
      if (activityId != null) sp.set("activity_id", String(activityId));
      return studyFetch<{ items: Record<string, unknown>[] }>(`/reading/attempts?${sp}`);
    },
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
  media: {
    upload: async (file: File, opts?: { kind?: string; role?: string; title?: string }) => {
      const form = new FormData();
      form.append("file", file);
      const sp = new URLSearchParams();
      if (opts?.kind) sp.set("kind", opts.kind);
      if (opts?.role) sp.set("role", opts.role);
      if (opts?.title) sp.set("title", opts.title);
      const q = sp.toString();
      return studyFetch<Record<string, unknown>>(`/media/upload${q ? `?${q}` : ""}`, {
        method: "POST",
        body: form,
        json: false,
      });
    },
  },
  lessonsCompletion: {
    report: () => studyFetch<Record<string, unknown>>("/lessons-completion/report"),
    migrateVisual: (dry_run = false) =>
      studyFetch<Record<string, unknown>>(
        `/lessons-completion/migrate-visual?dry_run=${dry_run ? "true" : "false"}`,
        { method: "POST", body: "{}" },
      ),
  },
  mediaCompletion: {
    report: () => studyFetch<Record<string, unknown>>("/media-completion/report"),
    imageGuide: () => studyFetch<{ roles: Record<string, Record<string, unknown>> }>("/media-completion/image-guide"),
    importPack: (pack_path?: string) =>
      studyFetch<Record<string, unknown>>(
        `/media-completion/import${pack_path ? `?pack_path=${encodeURIComponent(pack_path)}` : ""}`,
        { method: "POST", body: "{}" },
      ),
    apply: (only_missing = true, pack_path?: string) => {
      const sp = new URLSearchParams({ only_missing: String(only_missing) });
      if (pack_path) sp.set("pack_path", pack_path);
      return studyFetch<Record<string, unknown>>(`/media-completion/apply?${sp}`, {
        method: "POST",
        body: "{}",
      });
    },
    importLessonCovers: (pack_path?: string) =>
      studyFetch<Record<string, unknown>>(
        `/media-completion/import-lesson-covers${pack_path ? `?pack_path=${encodeURIComponent(pack_path)}` : ""}`,
        { method: "POST", body: "{}" },
      ),
    applyLessonCovers: (opts?: { only_missing?: boolean; update_draft_covers?: boolean; pack_path?: string }) => {
      const sp = new URLSearchParams({
        only_missing: String(opts?.only_missing ?? true),
        update_draft_covers: String(opts?.update_draft_covers ?? true),
      });
      if (opts?.pack_path) sp.set("pack_path", opts.pack_path);
      return studyFetch<Record<string, unknown>>(`/media-completion/apply-lesson-covers?${sp}`, {
        method: "POST",
        body: "{}",
      });
    },
    reuse: (q?: { q?: string; category?: string; concept?: string }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.category) sp.set("category", q.category);
      if (q?.concept) sp.set("concept", q.concept);
      const s = sp.toString();
      return studyFetch<{ items: Record<string, unknown>[] }>(`/media-completion/reuse${s ? `?${s}` : ""}`);
    },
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
    checkAnswer: (activityId: number, body: { question_id: string; choice_id: string }) =>
      studyFetch<{ correct: boolean; correct_choice_ids: string[]; explanation: string | null }>(
        `/activities/${activityId}/check-answer`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    checkActivity: (activityId: number, body: Record<string, unknown>) =>
      studyFetch<Record<string, unknown>>(
        `/activities/${activityId}/check-activity`,
        { method: "POST", body: JSON.stringify(body) },
      ),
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
    library: (q?: {
      q?: string;
      category?: string;
      age_band?: string;
      difficulty?: string;
      activity_type?: string;
      level_id?: string;
      unit?: string;
      topic?: string;
      content_type?: string;
      interaction_type?: string;
      audio_availability?: string;
      duration_max?: number;
    }) => {
      const sp = new URLSearchParams();
      if (q?.q) sp.set("q", q.q);
      if (q?.category) sp.set("category", q.category);
      if (q?.age_band) sp.set("age_band", q.age_band);
      if (q?.difficulty) sp.set("difficulty", q.difficulty);
      if (q?.activity_type) sp.set("activity_type", q.activity_type);
      if (q?.level_id) sp.set("level_id", q.level_id);
      if (q?.unit) sp.set("unit", q.unit);
      if (q?.topic) sp.set("topic", q.topic);
      if (q?.content_type) sp.set("content_type", q.content_type);
      if (q?.interaction_type) sp.set("interaction_type", q.interaction_type);
      if (q?.audio_availability) sp.set("audio_availability", q.audio_availability);
      if (q?.duration_max != null) sp.set("duration_max", String(q.duration_max));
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
    setCurriculumLesson: (body: { lesson_id: number; action: "add" | "remove" }) =>
      studyFetch<Record<string, unknown>>("/school/curricula/lesson", {
        method: "POST",
        body: JSON.stringify(body),
      }),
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
