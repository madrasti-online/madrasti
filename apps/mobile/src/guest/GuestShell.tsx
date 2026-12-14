import { BookOpen, Compass, Languages, Search, Sparkles, User } from "lucide-react-native";
import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

export type GuestTab = "explore" | "search" | "learn" | "quran" | "account";

const TABS: { id: GuestTab; icon: typeof Compass; labelKey: string }[] = [
  { id: "explore", icon: Compass, labelKey: "guest.explore" },
  { id: "search", icon: Search, labelKey: "guest.search" },
  { id: "learn", icon: BookOpen, labelKey: "guest.learn" },
  { id: "quran", icon: Sparkles, labelKey: "guest.quran" },
  { id: "account", icon: User, labelKey: "guest.account" },
];

type Props = {
  tab: GuestTab;
  onTab: (tab: GuestTab) => void;
  title?: string;
  children: React.ReactNode;
};

export function GuestShell({ tab, onTab, title, children }: Props) {
  const { t, locale, setLocale } = useI18n();
  const insets = useSafeAreaInsets();
  const next = locale === "ar" ? "en" : "ar";

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {title ? (
          <View>
            <Text style={styles.eyebrow}>MADRASTI</Text>
            <Text style={styles.title}>{title}</Text>
          </View>
        ) : (
          <Image source={require("../../assets/madrasti-logo.png")} style={styles.logo} resizeMode="contain" />
        )}
        <Pressable
          onPress={() => void setLocale(next)}
          style={styles.lang}
          accessibilityRole="button"
          accessibilityLabel={t("guest.change_language")}
        >
          <Languages size={14} color={lightTokens.brand} />
          <Text style={styles.langText}>{locale === "ar" ? "English" : "العربية"}</Text>
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: 108 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      <View style={[styles.nav, { bottom: Math.max(insets.bottom, 10) }]}>
        {TABS.map(({ id, icon: Icon, labelKey }) => {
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
              <Icon size={20} color={color} strokeWidth={1.9} />
              <Text style={[styles.navLabel, { color }]}>{t(labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: lightTokens.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: lightTokens.line,
    backgroundColor: lightTokens.bg,
  },
  logo: { width: 148, height: 44 },
  eyebrow: { fontSize: 9, fontWeight: "800", letterSpacing: 2, color: lightTokens.brand },
  title: { fontSize: 22, fontWeight: "700", color: lightTokens.ink },
  lang: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langText: { color: lightTokens.brand, fontSize: 12, fontWeight: "700" },
  body: { padding: 16, gap: 14 },
  nav: {
    position: "absolute",
    left: 12,
    right: 12,
    height: 70,
    borderRadius: 26,
    backgroundColor: lightTokens.solid,
    flexDirection: "row",
    padding: 7,
    elevation: 12,
  },
  navBtn: { flex: 1, borderRadius: 19, alignItems: "center", justifyContent: "center", gap: 3 },
  navOn: { backgroundColor: lightTokens.select },
  navLabel: { fontSize: 10, fontWeight: "700" },
});
