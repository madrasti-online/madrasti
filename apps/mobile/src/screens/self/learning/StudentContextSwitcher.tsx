/**
 * Student · "Learning context" switcher — port of the zip's `contextSwitcher()` (School /
 * Private Tutor / Self Study `.role-option` cards). Used on the student More/Account pages.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../../components/icons/Icon";
import { useTheme } from "../../../theme/ThemeContext";
import { SSection, SSectionHead } from "./parts";
import type { SelfStudentContext } from "./types";

export type StudentContextSwitcherProps = {
  contexts: SelfStudentContext[];
  active: SelfStudentContext["id"];
  onSwitch: (id: SelfStudentContext["id"]) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { title: "Learning context" };

export function StudentContextSwitcher(p: StudentContextSwitcherProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <SSection>
        <SSectionHead title={L.title} />
      </SSection>
      <View style={{ gap: 10 }}>
        {p.contexts.map((c) => {
          const on = p.active === c.id;
          const av =
            c.id === "self"
              ? { bg: colors.plumSoft, fg: colors.plum, icon: "spark" as const }
              : c.id === "tutor"
                ? { bg: colors.skySoft, fg: colors.sky, icon: "user" as const }
                : { bg: colors.brandSoft, fg: colors.brandDeep, icon: "book" as const };
          return (
            <View key={c.id} style={on ? { borderRadius: 23, borderWidth: 3, borderColor: `${colors.select}59`, margin: -3 } : undefined}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => p.onSwitch(c.id)}
                style={{
                  borderWidth: 1,
                  borderColor: on ? colors.select : colors.line,
                  borderRadius: 20,
                  padding: 14,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  backgroundColor: colors.panel,
                }}
              >
                <View style={{ width: 42, height: 42, borderRadius: 15, backgroundColor: av.bg, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={av.icon} size={24} color={av.fg} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 14, lineHeight: 17.6, fontWeight: "700", color: colors.ink }}>{c.label}</Text>
                  {/* inline <small> on a 16px line box: glyph sits 5.4px down, line ends 1px below it */}
                  <Text style={{ fontSize: 11, lineHeight: 13.6, marginTop: 5.4, marginBottom: 1, color: colors.muted }}>{c.sub}</Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}
