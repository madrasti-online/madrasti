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

export function joinSchool(code: string, link_password?: string) {
  return api<JoinResult>("/modules/academic/join", {
    method: "POST",
    body: JSON.stringify({ code, link_password: link_password || null }),
  });
}
