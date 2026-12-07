import * as SecureStore from "expo-secure-store";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import * as authApi from "../api/auth";
import type { TeacherKind, UserOut } from "../api/auth";
import { setTokenGetter } from "../api/client";
import { loadApiBaseUrl } from "../api/config";
import type { AppRole } from "../theme/colors";

const ACCESS_KEY = "madrasti_access";
const REFRESH_KEY = "madrasti_refresh";

export type AuthState = {
  ready: boolean;
  user: UserOut | null;
  accessToken: string | null;
  /** Active membership view — switchable when the account has multiple roles. */
  role: AppRole;
  setRole: (role: AppRole) => void;
  /** When role is teacher: school (invited) vs private (freelancer). */
  teacherKind: TeacherKind | null;
  accountConflict: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Merge fields into the signed-in user (e.g. avatar_url right after upload). */
  patchUser: (patch: Partial<UserOut>) => void;
  availableRoles: AppRole[];
};

function teacherKindFromUser(user: UserOut | null): TeacherKind | null {
  if (!user) return null;
  if (user.teacher_kind === "school" || user.teacher_kind === "private") return user.teacher_kind;
  // Fallback if older API: school membership wins — never treat as private when school teacher.
  const hasSchoolTeacher = (user.memberships || []).some((m) => m.role === "teacher");
  if (hasSchoolTeacher) return "school";
  if (user.tutor_profile) return "private";
  return null;
}

export const AuthContext = createContext<AuthState | null>(null);

function rolesFromUser(user: UserOut | null): AppRole[] {
  if (!user) return ["parent"];
  const set = new Set<AppRole>();
  for (const m of user.memberships || []) {
    if (m.role === "parent" || m.role === "teacher" || m.role === "student") set.add(m.role);
  }
  if (user.tutor_profile) set.add("teacher");
  if (set.size === 0) set.add("parent");
  return Array.from(set);
}

/** Prefer staff/student membership when present; otherwise parent (new accounts). */
function pickDefaultRole(user: UserOut): AppRole {
  const available = rolesFromUser(user);
  if (available.includes("teacher")) return "teacher";
  if (available.includes("student")) return "student";
  return available[0] || "parent";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserOut | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [role, setRoleState] = useState<AppRole>("parent");

  useEffect(() => {
    setTokenGetter(() => accessToken);
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !user) return;
    void import("../lib/push").then((m) => m.registerForPushAsync()).catch(() => undefined);
  }, [accessToken, user?.id]);

  const applyTokens = useCallback(async (tokens: authApi.TokenResponse) => {
    await SecureStore.setItemAsync(ACCESS_KEY, tokens.access_token);
    await SecureStore.setItemAsync(REFRESH_KEY, tokens.refresh_token);
    setAccessToken(tokens.access_token);
    setTokenGetter(() => tokens.access_token);
    const u = await authApi.me();
    setUser(u);
    setRoleState(pickDefaultRole(u));
    void import("../lib/push").then((m) => m.registerForPushAsync()).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadApiBaseUrl();
        const access = await SecureStore.getItemAsync(ACCESS_KEY);
        const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
        if (!access && !refresh) return;
        if (access) {
          setAccessToken(access);
          setTokenGetter(() => access);
          try {
            const u = await authApi.me();
            if (!cancelled) {
              setUser(u);
              setRoleState(pickDefaultRole(u));
            }
            return;
          } catch {
            /* try refresh */
          }
        }
        if (refresh) {
          const tokens = await authApi.refresh(refresh);
          if (!cancelled) await applyTokens(tokens);
        }
      } catch {
        await SecureStore.deleteItemAsync(ACCESS_KEY).catch(() => undefined);
        await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyTokens]);

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await authApi.login(email.trim(), password);
      await applyTokens(tokens);
    },
    [applyTokens],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string) => {
      const tokens = await authApi.register(fullName.trim(), email.trim(), password);
      await applyTokens(tokens);
    },
    [applyTokens],
  );

  const setRole = useCallback(
    (next: AppRole) => {
      const allowed = rolesFromUser(user);
      if (allowed.includes(next)) setRoleState(next);
    },
    [user],
  );

  const logout = useCallback(async () => {
    // Unregister push while the access token is still valid.
    await import("../lib/push").then((m) => m.unregisterPushAsync()).catch(() => undefined);
    setUser(null);
    setAccessToken(null);
    setRoleState("parent");
    setTokenGetter(() => null);
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  }, []);

  const refreshUser = useCallback(async () => {
    const u = await authApi.me();
    setUser((prev) => {
      // Keep a just-uploaded avatar if /me briefly returns without one.
      if (prev?.avatar_url && !u.avatar_url) {
        return { ...u, avatar_url: prev.avatar_url };
      }
      return u;
    });
    const allowed = rolesFromUser(u);
    setRoleState((prev) => (allowed.includes(prev) ? prev : pickDefaultRole(u)));
  }, []);

  const patchUser = useCallback((patch: Partial<UserOut>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const teacherKind = teacherKindFromUser(user);
  const accountConflict = Boolean(user?.account_conflict);
  const availableRoles = rolesFromUser(user);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      user,
      accessToken,
      role,
      setRole,
      teacherKind,
      accountConflict,
      login,
      register,
      logout,
      refreshUser,
      patchUser,
      availableRoles,
    }),
    [
      ready,
      user,
      accessToken,
      role,
      setRole,
      teacherKind,
      accountConflict,
      login,
      register,
      logout,
      refreshUser,
      patchUser,
      availableRoles,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
