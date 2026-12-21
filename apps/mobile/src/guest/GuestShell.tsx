import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandCornerBar } from "../components/BrandCornerBar";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";
import { GuestIcon, type GuestIconName } from "./GuestIcon";

export type GuestTab = "explore" | "search" | "learn" | "quran" | "account";

const TABS: { id: GuestTab; icon: GuestIconName; labelKey: string }[] = [
  { id: "explore", icon: "compass", labelKey: "guest.explore" },
  { id: "search", icon: "search", labelKey: "guest.search" },
  { id: "learn", icon: "book", labelKey: "guest.learn" },
  { id: "quran", icon: "gspark", labelKey: "guest.quran" },
  { id: "account", icon: "user", labelKey: "guest.account" },
];

type Props = {
  tab: GuestTab;
  onTab: (tab: GuestTab) => void;
  title?: string;
  /** Logo + language on one row, zip main padding. */
  explore?: boolean;
  /** Zip4 Search: logo header, page heading lives in the screen. */
  search?: boolean;
  /** Quran lesson is open: hide the main tabs. */
  lesson?: boolean;
  lessonMenu?: React.ReactNode;
  children: React.ReactNode;
};

export function GuestShell({ tab, onTab, title, explore = false, search = false, lesson = false, lessonMenu, children }: Props) {
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen}>
      <BrandCornerBar safeTop />
      {title && !explore && !search ? (
        <View style={styles.titleBlock}>
          <Text style={[styles.title, isRtl && styles.arText]}>{title}</Text>
        </View>
      ) : null}
      <ScrollView
        contentContainerStyle={
          lesson
            ? [styles.body, { paddingBottom: 148 + insets.bottom }]
            : explore || search
              ? [styles.bodyExplore, { paddingBottom: 110 + Math.max(0, insets.bottom - 14) }]
              : [styles.body, { paddingBottom: 108 + insets.bottom }]
        }
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {lesson ? lessonMenu : (

      <View style={[styles.nav, isRtl && styles.rowRtl, { bottom: Math.max(insets.bottom, 14) }]}>
        {TABS.map(({ id, icon, labelKey }) => {
          const on = tab === id;
          const color = on ? lightTokens.onSelect : "rgba(255,255,255,0.55)";
          return (
            <Pressable
              key={id}
              onPress={() => onTab(id)}
              style={[styles.navBtn, on && styles.navOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <GuestIcon name={icon} size={20} color={color} />
              <Text style={[styles.navLabel, { color }, isRtl && styles.arText]}>{t(labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightTokens.bg },
  rowRtl: { flexDirection: "row-reverse" },
  arText: { writingDirection: "rtl", textAlign: "right" },
  titleBlock: { paddingHorizontal: 16, paddingBottom: 4 },
  title: { fontSize: 22, fontWeight: "700", color: lightTokens.ink },
  body: { padding: 16, gap: 14 },
  bodyExplore: { paddingTop: 6, paddingHorizontal: 16, paddingBottom: 110 },
  nav: {
    position: "absolute",
    left: 12,
    right: 12,
    height: 70,
    borderRadius: 26,
    backgroundColor: lightTokens.solid,
    flexDirection: "row",
    padding: 7,
    shadowColor: lightTokens.solid,
    shadowOpacity: 0.55,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  navBtn: { flex: 1, borderRadius: 19, alignItems: "center", justifyContent: "center", gap: 4 },
  navOn: { backgroundColor: lightTokens.select },
  navLabel: { fontSize: 10, fontWeight: "600" },
});
