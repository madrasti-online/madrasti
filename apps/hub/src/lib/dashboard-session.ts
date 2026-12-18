import { supabase } from "@/integrations/supabase/client";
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
  // Prefer MariaDB JWT (Phase 2)
  try {
    const apiUser = await apiMe();
    if (apiUser) {
      let role: Role = mapApiUserToRole(apiUser);
      const available = listAvailableRoles(apiUser);
      // An account with no school/tutor link falls back to "parent". If it owns a Self Study
      // learner profile (adult independent learner) it is a self-study student, not a parent.
      if (role === "parent" && !(apiUser.memberships || []).length && !apiUser.tutor_profile) {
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
    // API down — fall through to demo / legacy cloud
  }

  // Legacy Supabase cloud (optional)
  try {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const { data: roles, error } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
      if (error) throw new Error("Your account permissions could not be loaded. Please try again.");
      const role = ["admin", "school", "tutor", "parent"].find((r) => roles?.some((row) => row.role === r));
      if (role !== "admin" && role !== "school" && role !== "tutor" && role !== "parent") {
        throw new Error("Your account needs a dashboard role. Ask the site owner to assign one before signing in.");
      }
      const email = data.user.email ?? "";
      const name = String(data.user.user_metadata["name"] ?? email.split("@")[0] ?? "Account");
      return {
        id: data.user.id,
        mode: "cloud",
        email,
        role,
        name,
        initials: initialsFrom(name),
        org: email,
        availableRoles: [role],
      };
    }
  } catch {
    /* ignore when Supabase not configured */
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
