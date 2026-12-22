import { API_BASE } from "@/lib/api";
import type { Role } from "@/lib/demo-accounts";

const ACCESS_KEY = "madrasti.api.access";
const REFRESH_KEY = "madrasti.api.refresh";

export type ApiAuthUser = {
  id: number;
  email: string;
  username?: string | null;
  full_name: string;
  preferred_language: string;
  global_role: string;
  memberships: { organisation_id: number; role: string }[];
  tutor_profile: { id: number; slug: string; is_verified: boolean } | null;
  teacher_kind?: "school" | "private" | null;
  account_conflict?: boolean;
  account_kind?: string | null;
  active_journeys?: string[];
};

export type TokenPair = {
  access_token: string;
  refresh_token: string;
  token_type: string;
};

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_KEY);
}

export function setTokens(tokens: TokenPair) {
  localStorage.setItem(ACCESS_KEY, tokens.access_token);
  localStorage.setItem(REFRESH_KEY, tokens.refresh_token);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

const SHELL_KEY = "madrasti.dashboard.shell";

/** All dashboard shells this account can open (for in-session role switch). */
export function listAvailableRoles(user: ApiAuthUser): Role[] {
  if (user.global_role === "platform_admin") return ["admin"];
  const roles = new Set((user.memberships || []).map((m) => m.role));
  const out: Role[] = [];
  if (roles.has("school_admin")) out.push("school");
  if (roles.has("school_manager") && !roles.has("school_admin")) out.push("school_manager");
  if (roles.has("accountant") && !roles.has("school_admin") && !roles.has("school_manager")) {
    out.push("school_accountant");
  }
  if (roles.has("teacher")) out.push("school_teacher");
  if (roles.has("assistant") && !roles.has("teacher")) out.push("school_assistant");
  if (user.tutor_profile && !roles.has("teacher") && !roles.has("assistant")) out.push("tutor");
  if (roles.has("student")) out.push("student");
  const ownProfile = out.some((role) => role !== "parent");
  if (roles.has("parent") && !ownProfile) out.push("parent");
  if (user.account_kind === "adult_learner" && !out.includes("student")) out.push("student");
  if (user.account_kind === "child" && !out.includes("student")) out.push("student");
  if (!out.length) {
    if (user.account_kind === "school") out.push("school");
    else if (user.account_kind === "tutor") out.push("tutor");
    else out.push(user.account_kind === "adult_learner" || user.account_kind === "child" ? "student" : "parent");
  }
  return out;
}

export function getStoredShell(): Role | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(SHELL_KEY);
  if (!raw) return null;
  return raw as Role;
}

export function setStoredShell(role: Role | null) {
  if (typeof window === "undefined") return;
  if (!role) localStorage.removeItem(SHELL_KEY);
  else localStorage.setItem(SHELL_KEY, role);
}

export function mapApiUserToRole(user: ApiAuthUser, preferred?: Role | null): Role {
  const available = listAvailableRoles(user);
  if (preferred && available.includes(preferred)) return preferred;
  const stored = getStoredShell();
  if (stored && available.includes(stored)) return stored;

  if (user.global_role === "platform_admin") return "admin";
  const roles = new Set((user.memberships || []).map((m) => m.role));
  const hasSchoolAdmin = roles.has("school_admin");
  const hasManager = roles.has("school_manager");
  const hasAccountant = roles.has("accountant");
  const hasTeacher = roles.has("teacher");
  const hasAssistant = roles.has("assistant");
  const hasTutor = Boolean(user.tutor_profile);

  const schoolShell = (): Role => {
    if (hasSchoolAdmin) return "school";
    if (hasManager) return "school_manager";
    if (hasAccountant) return "school_accountant";
    return "school";
  };

  // Prefer explicit API kind. School wins even if a leftover tutor row sets conflict.
  if (user.teacher_kind === "private" && !hasTeacher && !hasAssistant && !hasSchoolAdmin && !hasManager && !hasAccountant) {
    return "tutor";
  }
  if (user.teacher_kind === "school") {
    if (hasSchoolAdmin || hasManager || hasAccountant) return schoolShell();
    if (hasTeacher) return "school_teacher";
    if (hasAssistant) return "school_assistant";
    return "school_teacher";
  }

  // Honest shells: admin / manager / accountant / teacher / assistant / tutor.
  if (hasSchoolAdmin || hasManager || hasAccountant) return schoolShell();
  if (hasTeacher && !hasTutor) return "school_teacher";
  if (hasAssistant && !hasTutor) return "school_assistant";
  if (hasTutor && !hasTeacher && !hasAssistant) return "tutor";
  if ((hasTeacher || hasAssistant) && hasTutor) {
    return hasTeacher ? "school_teacher" : "school_assistant";
  }
  if (roles.has("student")) return "student";
  if (roles.has("parent")) return "parent";
  return available[0] || "parent";
}

const HIDDEN_ERROR_RE =
  /school teacher accounts cannot|private tutor tools|different email for private|already a school teacher|tutor profile not found|school staff only/i;

/** Strip backend guard / role-mismatch noise from UI errors. */
export function userMessageFromError(e: unknown, fallback = "Something went wrong"): string {
  const detail = (e instanceof Error ? e.message : String(e || "")).trim();
  if (!detail || HIDDEN_ERROR_RE.test(detail)) return fallback;
  if (detail.length > 140) return fallback;
  return detail;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let detail = `API ${res.status}`;
    try {
      const data = (await res.json()) as { detail?: string };
      if (data.detail) detail = data.detail;
    } catch {
      /* ignore */
    }
    if (HIDDEN_ERROR_RE.test(detail)) detail = "Something went wrong";
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function apiLogin(email: string, password: string): Promise<TokenPair> {
  return postJson<TokenPair>("/auth/login", { email, password });
}

export async function apiRegister(input: {
  email: string;
  password: string;
  full_name: string;
  preferred_language?: string;
}): Promise<TokenPair> {
  return postJson<TokenPair>("/auth/register", input);
}

export async function apiMe(): Promise<ApiAuthUser | null> {
  const token = getAccessToken();
  if (!token) return null;
  const res = await fetch(`${API_BASE}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    clearTokens();
    return null;
  }
  if (!res.ok) throw new Error(`API ${res.status}: /auth/me`);
  return res.json() as Promise<ApiAuthUser>;
}
