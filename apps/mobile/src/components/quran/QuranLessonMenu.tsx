import type { LucideIcon } from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { lightTokens } from "../../theme/designTokens";

export type QuranDockTab = {
  id: string;
  label: string;
  Icon: LucideIcon;
  exit?: boolean;
};

export type QuranDockSub = {
  id: string;
  label: string;
  Icon?: LucideIcon;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

const WHITE = "rgba(255,255,255,0.92)";

/** Green two-level Quran dock. White icons and labels, yellow highlight on the active item. */
export function QuranLessonMenu({
  tabs,
  active,
  onTab,
  subs,
  rtl = false,
  onExit,
}: {
  tabs: QuranDockTab[];
  active: string;
  onTab: (id: string) => void;
  subs: QuranDockSub[];
  rtl?: boolean;
  onExit?: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom: Math.max(insets.bottom, 10) }]}>
      {subs.length ? (
        <View style={[styles.submenu, rtl && styles.rowRtl]}>
          {subs.map((item) => {
            const on = Boolean(item.selected);
            const color = on ? lightTokens.onSelect : WHITE;
            return (
              <Pressable
                key={item.id}
                disabled={item.disabled}
                onPress={item.onPress}
                style={[styles.sub, on && styles.subOn, item.disabled && styles.off]}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: Boolean(item.disabled) }}
                accessibilityLabel={item.label}
              >
                {item.Icon ? <item.Icon size={16} color={color} strokeWidth={2} /> : null}
                <Text style={[styles.subLabel, { color }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={[styles.main, rtl && styles.rowRtl]}>
        {tabs.map((tab) => {
          const on = !tab.exit && active === tab.id;
          const color = on ? lightTokens.onSelect : WHITE;
          return (
            <Pressable
              key={tab.id}
              onPress={() => (tab.exit ? onExit?.() : onTab(tab.id))}
              style={[styles.nav, on && styles.navOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tab.label}
            >
              <tab.Icon size={20} color={color} strokeWidth={1.9} />
              <Text style={[styles.navLabel, { color }]} numberOfLines={1}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: "absolute",
    left: 12,
    right: 12,
    borderRadius: 26,
    backgroundColor: lightTokens.solid,
    padding: 8,
    gap: 8,
    shadowColor: lightTokens.solid,
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
    zIndex: 10,
  },
  rowRtl: { flexDirection: "row-reverse" },
  submenu: { flexDirection: "row", alignItems: "stretch", gap: 6 },
  sub: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  subOn: { backgroundColor: lightTokens.select },
  subLabel: { fontSize: 11, fontWeight: "700" },
  off: { opacity: 0.38 },
  main: { flexDirection: "row", alignItems: "stretch", minHeight: 58 },
  nav: { flex: 1, borderRadius: 18, alignItems: "center", justifyContent: "center", gap: 3, paddingVertical: 6 },
  navOn: { backgroundColor: lightTokens.select },
  navLabel: { fontSize: 10, fontWeight: "700" },
});
