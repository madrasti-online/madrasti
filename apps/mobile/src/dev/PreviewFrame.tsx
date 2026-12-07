/** Dev-only phone frame for comparing screens with the zip design (header + scroll + floating nav). */
import React from "react";
import { ScrollView, View } from "react-native";

import { AppHeader } from "../components/AppHeader";
import { BottomNav, type TabId } from "../components/BottomNav";
import type { AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";

export function PreviewFrame({
  role,
  privateTutor,
  tab,
  study,
  children,
}: {
  role: AppRole;
  privateTutor: boolean;
  tab: string;
  study: boolean;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: "#d9d4c8", alignItems: "center", justifyContent: "center" }}>
      <View
        style={{
          width: 390,
          height: 844,
          maxHeight: "100%",
          backgroundColor: colors.bg,
          overflow: "hidden",
          borderRadius: 28,
        }}
      >
        <AppHeader onOpenNotifications={() => undefined} teacherKind={privateTutor ? "private" : "school"} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 110 }}>
          {children}
        </ScrollView>
        <BottomNav
          role={role}
          teacherKind={privateTutor ? "private" : "school"}
          active={tab as TabId}
          onChange={() => undefined}
          study={study}
        />
      </View>
    </View>
  );
}
