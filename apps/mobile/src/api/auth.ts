import { api } from "./client";

export type AssistantPermissions = {
  attendance?: boolean;
  homework?: boolean;
  students?: boolean;
  announcements?: boolean;
  parent_messages?: boolean;
  fees_finance?: boolean;
};

export type Membership = {
  organisation_id: number;
  role: string;
  organisation_name?: string | null;
  status?: string | null;
  assistant_permissions?: AssistantPermissions | null;
};

export type TeacherKind = "school" | "private";

export type UserOut = {
  id: number;
  email: string;
  full_name: string;
  preferred_language: string;
  phone?: string | null;
  country_code?: string | null;
  avatar_url?: string | null;
  global_role: string;
  memberships: Membership[];
  tutor_profile?: { id: number; slug: string; is_verified: boolean } | null;
  /** school = invited school teacher; private = freelancer; null = neither or conflict */
  teacher_kind?: TeacherKind | null;
  account_conflict?: boolean;
  account_kind?: string | null;
  active_journeys?: string[];
  entitlements?: Record<string, unknown> | null;
  has_parent_pin?: boolean;
};

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  token_type?: string;
};

export function login(email: string, password: string) {
  return api<TokenResponse>("/auth/login", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ email, password }),
  });
}

export function register(full_name: string, email: string, password: string, preferred_language = "en") {
  return api<TokenResponse>("/auth/register", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ full_name, email, password, preferred_language }),
  });
}

export function refresh(refresh_token: string) {
  return api<TokenResponse>("/auth/refresh", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ refresh_token }),
  });
}

export function me() {
  return api<UserOut>("/auth/me");
}

export function saveOnboarding(account_kind: "parent" | "adult_learner", starting_journey: string) {
  return api<UserOut>("/auth/onboarding", {
    method: "POST",
    body: JSON.stringify({ account_kind, starting_journey, active_journeys: [starting_journey] }),
  });
}

export function setParentPin(pin: string) {
  return api<{ ok: boolean }>("/auth/parent-pin", { method: "POST", body: JSON.stringify({ pin }) });
}

export function verifyParentPin(pin: string) {
  return api<{ ok: boolean }>("/auth/parent-pin/verify", { method: "POST", body: JSON.stringify({ pin }) });
}

export function forgotPassword(email: string) {
  return api<{ ok: boolean }>("/auth/forgot-password", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ email }),
  });
}
