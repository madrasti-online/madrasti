import { router, type Href } from "expo-router";
import React, { createContext, useContext, useMemo } from "react";

import type { TabId } from "../components/BottomNav";

export type PreviewRole = "parent" | "teacher" | "tutor" | "student" | "self" | "tutorstudent" | "shared";

type PreviewNav = {
  role: PreviewRole;
  rtl: boolean;
  from?: PreviewRole;
  go: (page: string, role?: PreviewRole) => void;
  goTab: (tab: TabId) => void;
  back: () => void;
  logout: () => void;
};

const PreviewNavContext = createContext<PreviewNav | null>(null);

const TAB_PAGE: Record<string, Record<string, string>> = {
  parent: { home: "home", learn: "learn", messages: "messages", payments: "payments", more: "account" },
  teacher: { home: "home", classes: "classes", attendance: "attendance", homework: "homework", more: "more" },
  tutor: { home: "home", classes: "classes", calendar: "calendar", market: "market", more: "more" },
  student: { home: "home", classes: "classes", homework: "homework", progress: "progress", more: "more" },
  self: { home: "home", learn: "learn", practice: "practice", progress: "m-progress", more: "m-more" },
  tutorstudent: { home: "home", calendar: "home", progress: "progress", more: "more" },
  shared: { home: "more", more: "more" },
};

const MENU_PAGE: Record<string, Record<string, { role?: PreviewRole; page: string }>> = {
  parent: {
    documents: { page: "documents" },
    recordings: { page: "recordings" },
    messages: { page: "messages" },
    notifications: { page: "drawer-notifications" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
    calendar: { page: "learn" },
    school_extras: { page: "family" },
    privacy: { page: "privacy" },
    connect: { page: "family" },
    find_school: { page: "find-school" },
    find_tutor: { page: "find-tutor" },
    children: { page: "family" },
    kids_pins: { page: "family" },
    language: { page: "preferences" },
    settings: { page: "preferences" },
    account: { page: "drawer-profile" },
    quran: { page: "quran-page" },
    recitation: { page: "quran-page" },
    self_study: { role: "self", page: "home" },
    packs: { page: "payments" },
    safety: { page: "privacy" },
  },
  teacher: {
    documents: { page: "documents" },
    recordings: { page: "recordings" },
    messages: { page: "messages" },
    notifications: { page: "notifications" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
    calendar: { page: "calendar" },
    classes: { page: "classes" },
    availability: { page: "calendar" },
    privacy: { page: "account" },
    safety: { page: "drawer-safeguarding" },
  },
  tutor: {
    documents: { page: "documents" },
    recordings: { page: "recordings" },
    messages: { page: "messages" },
    notifications: { page: "notifications" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
    calendar: { page: "calendar" },
    profit: { page: "profit" },
    cashout: { page: "cashout" },
    bank: { page: "bank" },
    market: { page: "market" },
    availability: { page: "calendar" },
    privacy: { page: "account" },
    homework: { page: "classes" },
    safety: { page: "account" },
  },
  student: {
    documents: { page: "documents" },
    recordings: { page: "recordings" },
    messages: { page: "messages" },
    notifications: { page: "notifications" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
    calendar: { page: "classes" },
    privacy: { page: "account" },
    quran: { page: "quran-homework" },
    recitation: { page: "quran-homework" },
    self_study: { role: "self", page: "home" },
    safety: { page: "account" },
  },
  self: {
    profile: { page: "profile-student" },
    plan: { page: "m-plan" },
    timetable: { page: "m-timetable" },
    coach: { page: "m-coach" },
    placement: { page: "m-placement" },
    assessments: { page: "m-assessments" },
    achievements: { page: "m-achievements" },
    subscription: { page: "m-subscription" },
    saved: { page: "m-saved" },
    notifications: { page: "m-notifications" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
    help: { page: "m-help" },
    quran: { page: "quran" },
    recitation: { page: "quran" },
    safety: { page: "account" },
  },
  tutorstudent: {
    profile: { page: "profile-student" },
    calendar: { page: "home" },
    messages: { page: "messages" },
    notifications: { page: "notifications" },
    documents: { page: "documents" },
    preferences: { page: "preferences" },
    appearance: { page: "appearance" },
  },
};

export function previewHref(role: string, page: string, rtl: boolean, from?: string): Href {
  const q = new URLSearchParams({ role, page });
  if (rtl) q.set("rtl", "1");
  if (from) q.set("from", from);
  return `/design-preview?${q.toString()}` as Href;
}

export function morePageFor(role: string): string {
  return TAB_PAGE[role]?.more || "more";
}

export function PreviewNavProvider({
  role,
  rtl,
  from,
  children,
}: {
  role: PreviewRole;
  rtl: boolean;
  from?: PreviewRole;
  children: React.ReactNode;
}) {
  const value = useMemo<PreviewNav>(() => {
    const homeRole = role === "shared" && from ? from : role;
    const go = (page: string, nextRole: PreviewRole = role === "shared" && from ? from : role) => {
      router.push(previewHref(nextRole, page, rtl));
    };
    return {
      role,
      rtl,
      from,
      go,
      goTab: (tab) => {
        const page = TAB_PAGE[homeRole]?.[tab] || tab;
        go(page, homeRole);
      },
      back: () => go(morePageFor(homeRole), homeRole),
      logout: () => router.replace("/(auth)/login"),
    };
  }, [role, rtl, from]);

  return <PreviewNavContext.Provider value={value}>{children}</PreviewNavContext.Provider>;
}

export function usePreviewNav() {
  return useContext(PreviewNavContext);
}

export function usePreviewGo() {
  const nav = usePreviewNav();
  return (menuPage: string) => {
    if (!nav) return;
    const hit = MENU_PAGE[nav.role]?.[menuPage];
    if (hit) nav.go(hit.page, hit.role || nav.role);
    else nav.go(menuPage);
  };
}
