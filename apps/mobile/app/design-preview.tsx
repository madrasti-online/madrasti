/**
 * DEV ONLY — renders screens with mock data (no login) so they can be compared with the zip
 * design in a browser: /design-preview?role=parent&page=home&theme=dark&rtl=1
 */
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo } from "react";
import { I18nManager, Text, View } from "react-native";

import { AuthContext, type AuthState } from "../src/auth/AuthContext";
import { FocusModeProvider } from "../src/screens/self/learning/focusMode";
import { PreviewFrame } from "../src/dev/PreviewFrame";
import { pages as parent } from "../src/dev/preview/parent";
import { pages as self } from "../src/dev/preview/self";
import { pages as shared } from "../src/dev/preview/shared";
import { pages as student } from "../src/dev/preview/student";
import { pages as teacher } from "../src/dev/preview/teacher";
import { pages as tutor } from "../src/dev/preview/tutor";
import { pages as tutorstudent } from "../src/dev/preview/tutorstudent";
import type { PreviewPage } from "../src/dev/preview/types";
import { PreviewNavProvider, type PreviewRole } from "../src/dev/previewNav";
import { useI18n } from "../src/i18n";
import { useTheme } from "../src/theme/ThemeContext";

const REG: Record<string, Record<string, PreviewPage>> = { parent, teacher, tutor, student, self, tutorstudent, shared };
const APP_ROLE = { parent: "parent", teacher: "teacher", tutor: "teacher", student: "student", self: "student", tutorstudent: "student", shared: "parent" } as const;

export default function DesignPreview() {
  const q = useLocalSearchParams<{ role?: string; page?: string; theme?: string; rtl?: string; from?: string }>();
  const role = (q.role || "parent") as PreviewRole;
  const pageKey = q.page || "home";
  const page =
    REG[role]?.[pageKey] ||
    (role !== "shared" ? shared[pageKey] || (pageKey === "privacy" ? shared.account : undefined) : undefined);
  const { setPreference } = useTheme();
  const { setLocale } = useI18n() as unknown as { setLocale?: (l: "en" | "ar") => void };

  useEffect(() => {
    setPreference(q.theme === "dark" ? "dark" : "light");
  }, [q.theme, setPreference]);
  useEffect(() => {
    setLocale?.(q.rtl ? "ar" : "en");
  }, [q.rtl, setLocale]);

  const auth = useMemo(
    () =>
      ({
        ready: true,
        user: { id: 1, full_name: "Omar Rahman", email: "omar@example.com", avatar_url: null, memberships: [] },
        accessToken: "preview",
        role: APP_ROLE[role] ?? "parent",
        setRole: () => undefined,
        teacherKind: role === "tutor" ? "private" : "school",
        accountConflict: false,
        login: async () => undefined,
        register: async () => undefined,
        logout: async () => undefined,
        refreshUser: async () => undefined,
        enterChildMode: () => undefined,
        exitChildMode: async () => undefined,
        childMode: false,
        childModeChild: null,
        patchUser: () => undefined,
        availableRoles: ["parent", "teacher", "student"],
      }) as unknown as AuthState,
    [role],
  );

  if (!page)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>
          Unknown preview: {role}/{q.page}. Available: {Object.keys(REG[role] || {}).join(", ") || "none"}
        </Text>
      </View>
    );
  void I18nManager;
  const focus =
    role === "self" &&
    /^(lesson|quran-player|practice-run|m-placement)/.test(pageKey);
  return (
    <AuthContext.Provider value={auth}>
      <PreviewNavProvider
        role={role in REG ? role : "parent"}
        rtl={Boolean(q.rtl)}
        from={q.from && q.from in REG ? (q.from as PreviewRole) : undefined}
      >
      <FocusModeProvider>
      <PreviewFrame
        role={APP_ROLE[role]}
        privateTutor={role === "tutor"}
        tab={page.tab}
        study={role === "self"}
        tutorStudent={role === "tutorstudent"}
        focus={focus}
      >
        {page.render()}
      </PreviewFrame>
      </FocusModeProvider>
      </PreviewNavProvider>
    </AuthContext.Provider>
  );
}
