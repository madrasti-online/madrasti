import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import * as authApi from "../api/auth";
import type { TeacherKind, UserOut } from "../api/auth";
import { ApiError, api, setTokenGetter } from "../api/client";
import { loadApiBaseUrl } from "../api/config";
import * as SecureStore from "../lib/secureStorage";
import type { AppRole } from "../theme/colors";
import { restoreSession } from "./restoreSession";

const ACCESS_KEY = "madrasti_access";
const REFRESH_KEY = "madrasti_refresh";
const PAIR_KEY = "madrasti_token_pair_v1";
const CACHE_KEY = "madrasti_me_v1";
const meWith = (token: string) => api<UserOut>("/auth/me", { auth: false, headers: { Authorization: `Bearer ${token}` } });
type Pair = { access: string | null; refresh: string | null };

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
  /** Apply tokens from invite accept (or other auth handoff). */
  applySession: (tokens: authApi.TokenResponse) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  childMode: boolean;
  childModeChild: ChildModeChild | null;
  enterChildMode: (child: ChildModeChild) => void;
  exitChildMode: (pin: string) => Promise<void>;
  /** Merge fields into the signed-in user (e.g. avatar_url right after upload). */
  patchUser: (patch: Partial<UserOut>, expectedId?: number) => void;
  availableRoles: AppRole[];
};

export type ChildModeChild = {
  name: string;
  username: string | null;
  learnerId: number | null;
  studentId: number | null;
  familyChildId: number | null;
  school: boolean;
  self: "arabic" | "quran" | "both" | null;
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

const STAFF_MEMBERSHIP_ROLES = new Set([
  "school_admin",
  "school_manager",
  "accountant",
  "assistant",
]);

function rolesFromUser(user: UserOut | null): AppRole[] {
  if (!user) return ["parent"];
  const set = new Set<AppRole>();
  for (const m of user.memberships || []) {
    if (m.role === "parent" || m.role === "teacher" || m.role === "student") set.add(m.role);
    if (STAFF_MEMBERSHIP_ROLES.has(m.role)) set.add("staff");
  }
  if (user.tutor_profile) set.add("teacher");
  if (user.account_kind === "adult_learner" || user.account_kind === "child") set.add("student");
  if (user.account_kind === "parent") set.add("parent");
  for (const m of user.memberships || []) {
    const scopes = m.assistant_permissions;
    if (m.role === "assistant" && scopes && (scopes.attendance || scopes.homework || scopes.students)) {
      set.add("teacher");
    }
  }
  if (set.size === 0) {
    set.add(user.account_kind === "adult_learner" || user.account_kind === "child" ? "student" : "parent");
  }
  return Array.from(set);
}

export function assistantMobileScopes(user: UserOut | null) {
  const flags = {
    attendance: false,
    homework: false,
    students: false,
    announcements: false,
    parent_messages: false,
    fees_finance: false,
  };
  for (const m of user?.memberships || []) {
    if (m.role !== "assistant" || !m.assistant_permissions) continue;
    for (const key of Object.keys(flags) as Array<keyof typeof flags>) {
      if (m.assistant_permissions[key]) flags[key] = true;
    }
  }
  return flags;
}

export function isAssistantAccount(user: UserOut | null) {
  return Boolean(user?.memberships?.some((m) => m.role === "assistant"));
}

/** Prefer staff/student membership when present. Adult learners and children never default to parent. */
function pickDefaultRole(user: UserOut): AppRole {
  const available = rolesFromUser(user);
  if (user.account_kind === "adult_learner" || user.account_kind === "child") return "student";
  if (available.includes("teacher")) return "teacher";
  if (available.includes("staff")) return "staff";
  if (available.includes("student")) return "student";
  if (user.account_kind === "parent") return "parent";
  return available[0] || "parent";
}

/** Human label for the first school-staff membership (web-portal screen). */
export function staffMembershipLabel(user: UserOut | null): string | null {
  if (!user) return null;
  const labels: Record<string, string> = {
    school_admin: "a school admin",
    school_manager: "a school manager",
    accountant: "an accountant",
    assistant: "a teaching assistant",
  };
  for (const m of user.memberships || []) {
    if (labels[m.role]) return labels[m.role];
  }
  return "school staff";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserOut | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [role, setRoleState] = useState<AppRole>("parent");
  const [childMode, setChildMode] = useState(false);
  const [childModeChild, setChildModeChild] = useState<ChildModeChild | null>(null);

  const pair = useRef<Pair>({ access: null, refresh: null });
  const currentUser = useRef<UserOut | null>(null);
  const generation = useRef(0);
  const revision = useRef(0);
  const storageQueue = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((op: () => Promise<void>) => {
    const result = storageQueue.current.then(op);
    storageQueue.current = result.catch(() => undefined);
    return result;
  }, []);

  const install = useCallback((next: Pair) => {
    pair.current = next;
    setAccessToken(next.access);
    setTokenGetter(() => pair.current.access);
  }, []);
  const remember = useCallback((u: UserOut) => {
    currentUser.current = u;
    setUser(u);
    const binding = pair.current.refresh || pair.current.access;
    // Secure and bound to this token pair; a cache from another login must never be shown.
    const value = JSON.stringify({ binding, user: u });
    return enqueue(() => SecureStore.setItemAsync(CACHE_KEY, value)).catch(() => undefined);
  }, [enqueue]);
  const clearSession = useCallback(async () => {
    generation.current++;
    install({ access: null, refresh: null });
    currentUser.current = null;
    setUser(null);
    setRoleState("parent");
    setChildMode(false);
    await enqueue(async () => {
      // Tombstone first: a partial cleanup must not resurrect pre-upgrade tokens.
      await SecureStore.setItemAsync(PAIR_KEY, JSON.stringify({ access: null, refresh: null }));
      await Promise.all([CACHE_KEY, ACCESS_KEY, REFRESH_KEY].map(key => SecureStore.deleteItemAsync(key)));
    });
  }, [enqueue, install]);

  const persistPair = useCallback(async (tokens: authApi.TokenResponse) => {
    const next = { access: tokens.access_token, refresh: tokens.refresh_token };
    const epoch = generation.current;
    await enqueue(() => SecureStore.setItemAsync(PAIR_KEY, JSON.stringify(next)));
    if (generation.current !== epoch) throw new Error("Session changed");
    install(next);
    return next.access;
  }, [enqueue, install]);

  useEffect(() => {
    if (!accessToken || !user) return;
    void import("../lib/push").then((m) => m.registerForPushAsync()).catch(() => undefined);
  }, [accessToken, user?.id]);

  const applyTokens = useCallback(async (tokens: authApi.TokenResponse) => {
    const epoch = ++generation.current;
    const u = await meWith(tokens.access_token);
    if (generation.current !== epoch) return;
    await persistPair(tokens);
    generation.current++; // invalidate /me calls started using a previous account while logging in
    revision.current++;
    setRoleState(pickDefaultRole(u));
    await remember(u);
  }, [persistPair, remember]);

  const refreshUser = useCallback(async () => {
    const epoch = generation.current;
    const rev = ++revision.current;
    const u = await restoreSession(pair.current.access, pair.current.refresh, {
      me: meWith, renew: authApi.refresh,
      install: async (tokens) => {
        if (epoch !== generation.current) throw new Error("Session changed");
        const access = await persistPair(tokens);
        if (currentUser.current) await remember(currentUser.current); // retain offline cache across rotation
        return access;
      },
      // Both /auth/me and /auth/refresh return 401 for a rejected/disabled identity.
      // A proxy 403 or application permission denial is not proof that the token expired.
      rejected: e => e instanceof ApiError && e.status === 401,
      invalidate: async () => { if (epoch === generation.current && rev === revision.current) await clearSession(); },
    });
    if (u && epoch === generation.current && rev === revision.current) {
      const hadUser = currentUser.current?.id === u.id;
      setRoleState(prev => hadUser && rolesFromUser(u).includes(prev) ? prev : pickDefaultRole(u));
      await remember(u);
    }
  }, [clearSession, persistPair, remember]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadApiBaseUrl();
        const stored = await SecureStore.getItemAsync(PAIR_KEY);
        const next: Pair = stored ? JSON.parse(stored) : {
          access: await SecureStore.getItemAsync(ACCESS_KEY),
          refresh: await SecureStore.getItemAsync(REFRESH_KEY),
        };
        if (cancelled || (!next.access && !next.refresh)) return;
        install(next);
        try {
          const cached = JSON.parse((await SecureStore.getItemAsync(CACHE_KEY)) || "null");
          if (!cancelled && cached?.binding === (next.refresh || next.access) && cached.user?.id) {
            currentUser.current = cached.user;
            setUser(cached.user);
            setRoleState(pickDefaultRole(cached.user));
          }
        } catch { /* the server remains authoritative if the cache cannot be used */ }
        if (!cancelled) await refreshUser();
      } catch {
        // Offline, timeout, 5xx or storage error: keep the pair and retry on foreground.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [install, refreshUser]);

  useEffect(() => {
    if (!ready) return;
    const listener = AppState.addEventListener("change", state => {
      if (state === "active" && (pair.current.access || pair.current.refresh)) {
        void refreshUser().catch(() => undefined);
      }
    });
    return () => listener.remove();
  }, [ready, refreshUser]);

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
      if (childMode || user?.account_kind === "child") return;
      const allowed = rolesFromUser(user);
      if (allowed.includes(next)) setRoleState(next);
    },
    [user, childMode],
  );

  const enterChildMode = useCallback((child: ChildModeChild) => {
    setChildModeChild(child);
    setChildMode(true);
    setRoleState("student");
  }, []);

  const exitChildMode = useCallback(async (pin: string) => {
    await authApi.verifyParentPin(pin);
    setChildMode(false);
    setChildModeChild(null);
    if (currentUser.current) setRoleState(pickDefaultRole(currentUser.current));
  }, []);

  const logout = useCallback(async () => {
    // Unregister push while the access token is still valid.
    await import("../lib/push").then((m) => m.unregisterPushAsync()).catch(() => undefined);
    await clearSession();
  }, [clearSession]);

  const patchUser = useCallback((patch: Partial<UserOut>, expectedId?: number) => {
    const prev = currentUser.current;
    if (!prev || (expectedId !== undefined && prev.id !== expectedId)) return;
    revision.current++;
    void remember({ ...prev, ...patch });
  }, [remember]);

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
      applySession: applyTokens,
      logout,
      refreshUser,
      patchUser,
      availableRoles,
      childMode,
      childModeChild,
      enterChildMode,
      exitChildMode,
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
      applyTokens,
      logout,
      refreshUser,
      patchUser,
      availableRoles,
      childMode,
      childModeChild,
      enterChildMode,
      exitChildMode,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
