import { api } from "./client";

export type JoinLookup = {
  join_code: string;
  join_url?: string;
  school: { id: number; name: string; slug?: string; city?: string | null };
};

export type JoinResult = {
  organisation_id: number;
  school_name: string;
  joined: boolean;
  linked_children?: number;
  message: string;
};

export function lookupJoinCode(code: string) {
  return api<JoinLookup>(`/modules/academic/join/${encodeURIComponent(code)}`, { auth: false });
}

export function joinSchool(code: string, link_password?: string, student_ids?: number[]) {
  return api<JoinResult>("/modules/academic/join", {
    method: "POST",
    body: JSON.stringify({ code, link_password: link_password || null, student_ids: student_ids || null }),
  });
}

export type ParentInviteLookup = {
  email: string;
  parent_name?: string | null;
  short_code?: string | null;
  account_exists?: boolean;
  school?: { id: number; name: string; slug: string } | null;
};

export function lookupParentInvite(code: string) {
  const q = new URLSearchParams({ code: code.trim().toUpperCase() });
  return api<ParentInviteLookup>(`/modules/academic/parent-invites/lookup?${q}`, { auth: false });
}

export function acceptParentInvite(input: {
  code: string;
  full_name: string;
  password?: string;
}) {
  return api<{
    access_token: string;
    refresh_token: string;
    token_type?: string;
    user: { id: number; email: string; full_name?: string | null };
  }>("/modules/academic/parent-invites/accept", {
    method: "POST",
    auth: false,
    body: JSON.stringify({
      code: input.code.trim().toUpperCase(),
      full_name: input.full_name.trim(),
      password: input.password || undefined,
    }),
  });
}
