import { api } from "./client";

export type Membership = {
  organisation_id: number;
  role: string;
  organisation_name?: string | null;
  status?: string | null;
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

export function forgotPassword(email: string) {
  return api<{ ok: boolean }>("/auth/forgot-password", {
    method: "POST",
    auth: false,
    body: JSON.stringify({ email }),
  });
}
