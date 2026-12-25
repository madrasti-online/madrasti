/** Dev-only phone frame for comparing screens with the zip design (header + scroll + floating nav). */
import React from "react";
import { ScrollView, View } from "react-native";

import { AppHeader } from "../components/AppHeader";
import { BottomNav, type TabId } from "../components/BottomNav";
import type { AppRole } from "../theme/colors";
import { selfStudyBg } from "../theme/designTokens";
import { useTheme } from "../theme/ThemeContext";
import { useFocusDock } from "../screens/self/learning/focusMode";
import { usePreviewGo, usePreviewNav } from "./previewNav";

export function PreviewFrame({
  role,
  privateTutor,
  tab,
  study,
  tutorStudent = false,
  focus = false,
  children,
}: {
  role: AppRole;
  privateTutor: boolean;
  tab: string;
  study: boolean;
  tutorStudent?: boolean;
  /** Zip focus mode: lesson, Quran player, practice run and placement hide the header and nav. */
  focus?: boolean;
  children: React.ReactNode;
}) {
  const { colors, resolved } = useTheme();
  const dock = useFocusDock();
  const lessonDock = Boolean(dock);
  const nav = usePreviewNav();
  const openMenu = usePreviewGo();
  const pageBg = study || tutorStudent ? selfStudyBg[resolved] : colors.bg;
  const activeTab = (tab === "account" ? "more" : tab) as TabId;
  return (
    <View style={{ flex: 1, backgroundColor: "#d9d4c8", alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          width: 390,
          height: 844,
          maxHeight: "100%",
          backgroundColor: pageBg,
          overflow: "hidden",
          borderRadius: 28,
        }}
        nativeID="madrasti-phone"
      >
        {focus || lessonDock ? null : (
          <AppHeader
            onOpenNotifications={() => openMenu("notifications")}
            onOpenProfile={() => (role === "parent" ? nav?.go("drawer-profile") : nav?.goTab("more"))}
            teacherKind={privateTutor ? "private" : "school"}
            learningModes={role === "parent" ? ["school", "self_study", "tutor"] : []}
            learningMode={role === "parent" ? "school" : null}
            onLearningMode={() => undefined}
            kids={role === "parent" ? [{ id: 1, name: "Yousef Saleh", hasPin: true }, { id: 2, name: "Layla Saleh", hasPin: false }] : []}
            onKidPin={async () => undefined}
            onSetKidPin={async () => undefined}
          />
        )}
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: focus || lessonDock ? 20 : 8, paddingBottom: focus || lessonDock ? 148 : 110 }}
        >
          {children}
        </ScrollView>
        {lessonDock ? dock : focus ? null : (
          <BottomNav
            role={role}
            teacherKind={privateTutor ? "private" : "school"}
            active={activeTab}
            onChange={(next) => nav?.goTab(next)}
            study={study}
            tutorStudent={tutorStudent}
          />
        )}
      </View>
    </View>
  );
}
