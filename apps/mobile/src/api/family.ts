import { api } from "./client";
import type { Child } from "./learning";

export type FamilyChildSchool = { id: number; name: string; student_id: number };

export type FamilyChildRow = {
  id: number;
  full_name: string;
  user_id: number | null;
  username: string | null;
  has_login: boolean;
  has_pin?: boolean;
  is_active: boolean;
  schools?: FamilyChildSchool[];
};

export type ChildLinkCandidate = { id: number; full_name: string; user_id?: number | null };

export const familyApi = {
  list: () => api<FamilyChildRow[]>("/modules/academic/parent/family-children"),
  schoolChildren: () => api<Child[]>("/modules/academic/parent/children"),
  create: (body: { full_name: string; username: string; password: string }) =>
    api<FamilyChildRow>("/modules/academic/parent/family-children", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createSchoolLogin: (
    studentId: number,
    body: { username: string; password: string; family_child_id?: number; create_new?: boolean },
  ) =>
    api<{ student_id: number; family_child_id: number; username: string }>(
      `/modules/academic/parent/children/${studentId}/login`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  createFamilyLogin: (familyChildId: number, body: { username: string; password: string }) =>
    api<{ id: number; username: string; has_login: boolean }>(
      `/modules/academic/parent/family-children/${familyChildId}/login`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  setUsername: (family_child_id: number, username: string) =>
    api<{ username: string }>("/modules/academic/parent/child-login/username", {
      method: "POST",
      body: JSON.stringify({ family_child_id, username }),
    }),
  linkSchoolChild: (studentId: number, body: { family_child_id?: number; create_new?: boolean }) =>
    api(`/modules/academic/parent/children/${studentId}/link`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  resetPassword: (family_child_id: number, password: string) =>
    api("/modules/academic/parent/child-login/reset-password", {
      method: "POST",
      body: JSON.stringify({ family_child_id, password }),
    }),
  disable: (family_child_id: number) =>
    api("/modules/academic/parent/child-login/disable", {
      method: "POST",
      body: JSON.stringify({ family_child_id }),
    }),
  enable: (family_child_id: number) =>
    api("/modules/academic/parent/child-login/enable", {
      method: "POST",
      body: JSON.stringify({ family_child_id }),
    }),
  setChildPin: (familyChildId: number, pin: string) =>
    api<{ ok: boolean; has_pin: boolean }>(`/modules/academic/parent/family-children/${familyChildId}/pin`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),
  verifyChildPin: (familyChildId: number, pin: string) =>
    api<{ ok: boolean }>(`/modules/academic/parent/family-children/${familyChildId}/pin/verify`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),
  join: (code: string, link_password?: string, student_ids?: number[]) =>
    api<{ linked_children?: number; message?: string }>("/modules/academic/join", {
      method: "POST",
      body: JSON.stringify({ code, link_password: link_password || null, student_ids: student_ids || null }),
    }),
  addSchool: (familyChildId: number, code: string, link_password?: string) =>
    api<{ family_child_id: number; student_id: number; school_id: number; school_name: string }>(
      `/modules/academic/parent/family-children/${familyChildId}/school`,
      { method: "POST", body: JSON.stringify({ code, link_password: link_password || null }) },
    ),
  removeSchool: (familyChildId: number, schoolId: number) =>
    api<{ ok: boolean }>(`/modules/academic/parent/family-children/${familyChildId}/school/${schoolId}`, {
      method: "DELETE",
    }),
};
