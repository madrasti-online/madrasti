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
};
