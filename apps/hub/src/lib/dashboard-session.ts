import { getDemoUser, type DemoUser, type Role } from "@/lib/demo-accounts";
import {
  apiMe,
  clearTokens,
  listAvailableRoles,
  mapApiUserToRole,
  setStoredShell,
  type ApiAuthUser,
} from "@/lib/api-auth";
import { fetchStudentMenuAccess } from "@/lib/student-menu";

export type DashboardUser = DemoUser & {
  mode: "demo" | "api" | "cloud";
  id: string;
  availableRoles?: Role[];
  apiUser?: ApiAuthUser;
};

function initialsFrom(name: string) {
  return name
    .split(" ")
    .map((n) => n[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export async function getDashboardUser(): Promise<DashboardUser | null> {
  try {
    const apiUser = await apiMe();
    if (apiUser) {
      let role: Role = mapApiUserToRole(apiUser);
      const available = listAvailableRoles(apiUser);
      if (apiUser.global_role === "platform_admin") {
        role = "admin";
        if (!available.includes("admin")) available.push("admin");
      } else if (apiUser.account_kind === "adult_learner" || apiUser.account_kind === "child") {
        role = "student";
        if (!available.includes("student")) available.push("student");
      } else if (apiUser.account_kind === "parent") {
        const schoolStaff = (apiUser.memberships || []).some((m) => m.role !== "parent" && m.role !== "student");
        const studentOnly = (apiUser.memberships || []).some((m) => m.role === "student");
        if (!schoolStaff && !apiUser.tutor_profile && !studentOnly) {
          if (!available.includes("parent")) available.push("parent");
          role = "parent";
        }
      } else if (role === "parent" && !(apiUser.memberships || []).length && !apiUser.tutor_profile) {
        try {
          const access = await fetchStudentMenuAccess();
          if (access.learner_id) {
            role = "student";
            if (!available.includes("student")) available.push("student");
          }
        } catch {
          /* keep parent when the Self Study API is unavailable */
        }
      }
      return {
        id: String(apiUser.id),
        mode: "api",
        email: apiUser.email,
        role,
        name: apiUser.full_name,
        initials: initialsFrom(apiUser.full_name || apiUser.username || apiUser.email),
        org: apiUser.username || apiUser.email,
        availableRoles: available,
        apiUser,
      };
    }
  } catch {
    // API down — fall through to demo
  }

  const demo = getDemoUser();
  return demo ? { ...demo, id: demo.email, mode: "demo", availableRoles: [demo.role] } : null;
}

/** Switch dashboard shell without re-login (API accounts with multiple memberships). */
export function switchDashboardRole(user: DashboardUser, next: Role): DashboardUser | null {
  const allowed = user.availableRoles || [];
  if (!allowed.includes(next)) return null;
  setStoredShell(next);
  return { ...user, role: next };
}

export function signOutLocal() {
  clearTokens();
  setStoredShell(null);
}
