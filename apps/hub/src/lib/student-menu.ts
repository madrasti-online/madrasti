import { useQuery } from "@tanstack/react-query";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

/** What the student sidebar may show (computed by the API from school links + subscriptions). */
export type StudentMenuAccess = {
  show_self_study: boolean;
  show_school: boolean;
  arabic_access: boolean;
  quran_access: boolean;
  subscribed: boolean;
  school_linked: boolean;
  test_account: boolean;
  scopes: string[];
  learner_id: number | null;
};

export async function fetchStudentMenuAccess(): Promise<StudentMenuAccess> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/self_study/menu-access`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`menu-access ${res.status}`);
  return (await res.json()) as StudentMenuAccess;
}

/** `userId` is part of the cache key so a different account never reuses the previous account's menu. */
export function useStudentMenuAccess(enabled: boolean, userId: string) {
  return useQuery({
    queryKey: ["student-menu-access", userId],
    queryFn: fetchStudentMenuAccess,
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/** Sidebar page ids that belong to each student menu group. */
export const SELF_STUDY_PAGE_IDS = new Set(["quran", "arabic"]);
export const SCHOOL_PAGE_IDS = new Set(["homework"]);

/**
 * Filter the student page list. While access is unknown (loading) the conditional pages are hidden;
 * if the request fails we fall back to showing everything so the account is never locked out.
 */
export function filterStudentPages<T extends { id: string }>(
  pages: T[],
  access: StudentMenuAccess | undefined,
  failed: boolean,
): T[] {
  if (failed) return pages;
  return pages.filter((p) => {
    if (SELF_STUDY_PAGE_IDS.has(p.id)) {
      if (!access) return false;
      if (!access.show_self_study) return false;
      if (p.id === "quran") return access.quran_access || !access.subscribed || access.test_account;
      if (p.id === "arabic") return access.arabic_access || !access.subscribed || access.test_account;
      return true;
    }
    if (SCHOOL_PAGE_IDS.has(p.id)) return Boolean(access?.show_school);
    return true;
  });
}
