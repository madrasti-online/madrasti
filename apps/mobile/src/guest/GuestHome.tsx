import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";
import { GuestIcon, type GuestIconName } from "./GuestIcon";
import type { GuestTab } from "./GuestShell";

type Props = { onTab: (tab: GuestTab) => void; onPlans: () => void };

type Door = {
  key: string;
  tab?: GuestTab;
  plans?: boolean;
  icon: GuestIconName;
  tone: "" | "amber" | "blue";
  tag: string;
  title: string;
  sub: string;
};

/** Zip4 guest Explore (`explore()` in madrasti-guest.js). */
export function GuestHome({ onTab, onPlans }: Props) {
  const { t, isRtl, locale } = useI18n();
  const arabic = locale === "ar";
  const [ch, setCh] = useState(0);
  const display = arabic ? "IBMPlexSansArabic_700Bold" : "BricolageGrotesque_700Bold";
  const arText = arabic ? styles.arText : null;
  const chFont = isRtl ? "IBMPlexSansArabic_700Bold" : "BricolageGrotesque_700Bold";
  const float = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let stopped = false;
    const start = () => {
      if (stopped) return;
      Animated.loop(
        Animated.sequence([
          Animated.timing(float, { toValue: 1, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(float, { toValue: 0, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ).start();
      Animated.loop(
        Animated.timing(spin, { toValue: 1, duration: 18000, easing: Easing.linear, useNativeDriver: true }),
      ).start();
    };
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!reduce) start();
    });
    return () => {
      stopped = true;
      float.stopAnimation();
      spin.stopAnimation();
    };
  }, [float, spin]);

  const rise = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });
  const turn = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  const doors: Door[] = [
    {
      key: "search",
      tab: "search",
      icon: "pin",
      tone: "",
      tag: t("guest.schools_tag"),
      title: t("guest.schools_title"),
      sub: t("guest.schools_sub"),
    },
    {
      key: "learn",
      tab: "learn",
      icon: "book",
      tone: "amber",
      tag: t("guest.arabic_tag"),
      title: t("guest.arabic_title"),
      sub: t("guest.arabic_sub"),
    },
    {
      key: "quran",
      tab: "quran",
      icon: "gspark",
      tone: "",
      tag: t("guest.quran_tag"),
      title: t("guest.quran_door"),
      sub: t("guest.quran_sub"),
    },
    {
      key: "plans",
      plans: true,
      icon: "money",
      tone: "blue",
      tag: t("guest.plans_tag"),
      title: t("guest.plans_title"),
      sub: t("guest.plans_sub"),
    },
  ];

  return (
    <View>
      <Text
        pointerEvents="none"
        style={[styles.chProbe, { fontFamily: chFont, left: -9999 }]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && w !== ch) setCh(w);
        }}
      >
        0
      </Text>

      <View style={[styles.hero, arabic && styles.heroAr]}>
        <Animated.Text
          pointerEvents="none"
          style={[styles.dad, arabic ? styles.dadAr : styles.dadEn, { transform: [{ translateY: rise }] }]}
        >
          ض
        </Animated.Text>
        <Animated.View
          pointerEvents="none"
          style={[styles.orbit, arabic ? styles.orbitAr : styles.orbitEn, { transform: [{ rotate: turn }] }]}
        >
          <View style={styles.orbitIcon}>
            <GuestIcon name="book" size={16} color={lightTokens.onSelect} />
          </View>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.spark, arabic ? styles.sparkAr : styles.sparkEn, { transform: [{ translateY: rise }] }]}
        >
          <GuestIcon name="gspark" size={16} color={lightTokens.saffron} />
        </Animated.View>
        <View style={[styles.heroCopy, arabic && styles.heroCopyAr]}>
          <View style={[styles.chip, arabic && styles.chipAr]}>
            <GuestIcon name="gspark" size={14} color={lightTokens.saffron} />
            <Text style={[styles.chipText, arText]}>{t("guest.welcome")}</Text>
          </View>
          <Text
            style={[
              styles.heroTitle,
              arabic && styles.heroTitleAr,
              { fontFamily: display },
              arabic
                ? null
                : Platform.OS === "web"
                  ? ({ maxWidth: "11ch" } as object)
                  : ch > 0
                    ? { maxWidth: ch * 11 }
                    : null,
            ]}
          >
            {t("guest.hero_title")}
          </Text>
          <Text
            style={[
              styles.heroSub,
              arText,
              arabic
                ? styles.heroSubAr
                : Platform.OS === "web"
                  ? ({ maxWidth: "26ch" } as object)
                  : ch > 0
                    ? { maxWidth: ch * 26 }
                    : null,
            ]}
          >
            {t("guest.hero_sub")}
          </Text>
          <Pressable
            onPress={() => onTab("search")}
            style={({ pressed }) => [styles.cta, arabic && styles.ctaAr, pressed && styles.pressed]}
          >
            <Text style={styles.ctaText}>{t("guest.start")}</Text>
            <GuestIcon name="arrow" size={18} color={lightTokens.onSelect} flip={isRtl} />
          </Pressable>
        </View>
      </View>

      <View style={[styles.tabs, arabic && styles.rowRtl]}>
        {(
          [
            ["search", "compass", "guest.discover"],
            ["learn", "book", "guest.practise"],
            ["quran", "gspark", "guest.memorise"],
          ] as const
        ).map(([tab, icon, key]) => (
          <Pressable key={tab} onPress={() => onTab(tab)} style={[styles.tabBtn, arabic && styles.rowRtl]}>
            <GuestIcon name={icon} size={18} color={lightTokens.brand} />
            <Text style={styles.tabText}>{t(key)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={[styles.eyebrow, arText]}>{t("guest.three")}</Text>
        <Text style={[styles.h2, { fontFamily: display }, arText]}>{t("guest.today")}</Text>
      </View>

      <View style={styles.stack}>
        {doors.map((door) => {
          const amber = door.tone === "amber";
          const blue = door.tone === "blue";
          const iconBg = amber ? lightTokens.saffronSoft : blue ? lightTokens.skySoft : lightTokens.brandSoft;
          const iconFg = amber ? lightTokens.saffronInk : blue ? lightTokens.sky : lightTokens.brand;
          return (
            <Pressable
              key={door.key}
              onPress={() => {
                if (door.plans) onPlans();
                else if (door.tab) onTab(door.tab);
              }}
              style={({ pressed }) => [styles.way, arabic && styles.rowRtl, pressed && styles.pressed]}
            >
              <View style={[styles.listIcon, { backgroundColor: iconBg }]}>
                <GuestIcon name={door.icon} size={18} color={iconFg} />
              </View>
              <View style={styles.wayBody}>
                <Text style={[styles.wayTag, arText]}>{door.tag}</Text>
                <Text style={[styles.wayTitle, { fontFamily: display }, arText]}>{door.title}</Text>
                <Text style={[styles.waySub, arText]}>{door.sub}</Text>
              </View>
              <View style={styles.go}>
                <GuestIcon name="arrow" size={18} color={lightTokens.onBrand} flip={isRtl} />
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.have}>
        <Text style={[styles.haveTitle, { fontFamily: display }, arText]}>
          {t("guest.new_here")}
        </Text>
        <View style={[styles.two, arabic && styles.rowRtl]}>
          <Pressable
            onPress={() => router.push("/(auth)/register")}
            style={({ pressed }) => [styles.twoBtn, styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>{t("guest.create_new")}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push("/(auth)/login")}
            style={({ pressed }) => [styles.twoBtn, styles.soft, pressed && styles.pressed]}
          >
            <Text style={styles.softText}>{t("guest.sign_in")}</Text>
          </Pressable>
        </View>
        <Pressable
          onPress={() => router.push("/(auth)/register?next=school")}
          style={({ pressed }) => [styles.invite, arabic && styles.rowRtl, pressed && styles.pressed]}
        >
          <GuestIcon name="qr" size={16} color={lightTokens.brand} />
          <Text style={styles.inviteText}>{t("guest.have_invite")}</Text>
        </Pressable>
      </View>

      <Text style={styles.foot}>{t("guest.foot")}</Text>
    </View>
  );
}

const cardShadow = {
  shadowColor: "#12333a",
  shadowOpacity: 0.14,
  shadowRadius: 9,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  chProbe: {
    position: "absolute",
    opacity: 0,
    fontSize: 28,
    fontFamily: "BricolageGrotesque_700Bold",
  },
  hero: {
    minHeight: 212,
    borderRadius: 26,
    backgroundColor: lightTokens.brand,
    padding: 16,
    overflow: "hidden",
  },
  dad: {
    position: "absolute",
    top: 16,
    fontSize: 124,
    lineHeight: 132,
    color: "rgba(242, 175, 72, 0.58)",
    fontFamily: "IBMPlexSansArabic_700Bold",
    fontWeight: "700",
  },
  dadEn: { right: 8, top: 32 },
  dadAr: { left: -4, right: undefined, top: 118, fontSize: 108, lineHeight: 112 },
  orbit: {
    position: "absolute",
    top: 36,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.35)",
  },
  orbitEn: { right: 18 },
  orbitAr: { left: 8, top: 128 },
  orbitIcon: {
    position: "absolute",
    top: -12,
    left: 44,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: lightTokens.saffron,
    alignItems: "center",
    justifyContent: "center",
  },
  spark: { position: "absolute", top: 12 },
  sparkEn: { right: 18 },
  sparkAr: { left: 10, top: 108 },
  heroCopy: { maxWidth: "68%", gap: 8, alignSelf: "flex-start" },
  heroAr: { minHeight: 276 },
  heroCopyAr: { alignSelf: "stretch", alignItems: "flex-end", maxWidth: "100%" },
  arText: { textAlign: "right", writingDirection: "rtl" },
  rowRtl: { flexDirection: "row-reverse" },
  heroTitleAr: {
    textAlign: "right",
    writingDirection: "rtl",
    alignSelf: "flex-end",
    maxWidth: "72%",
    fontFamily: "IBMPlexSansArabic_700Bold",
    fontWeight: "800",
    fontSize: 26,
    lineHeight: 34,
  },
  heroSubAr: { alignSelf: "stretch", maxWidth: "72%" },
  chip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
    zIndex: 1,
  },
  chipAr: { alignSelf: "flex-end", flexDirection: "row-reverse" },
  chipText: { color: "#ffffff", fontSize: 11, lineHeight: 16.5, fontWeight: "700" },
  heroTitle: {
    zIndex: 1,
    marginTop: 14,
    marginBottom: 8,
    fontSize: 28,
    lineHeight: 30.8,
    fontWeight: "700",
    color: "#ffffff",
  },
  heroSub: {
    zIndex: 1,
    color: "rgba(255,255,255,0.78)",
    fontSize: 13,
    lineHeight: 19.5,
  },
  cta: {
    zIndex: 1,
    alignSelf: "flex-start",
    marginTop: 16,
    height: 44,
    borderRadius: 14,
    backgroundColor: lightTokens.select,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  ctaAr: { alignSelf: "flex-end", flexDirection: "row-reverse" },
  ctaText: { color: lightTokens.onSelect, fontSize: 14, fontWeight: "700", textAlign: "center" },
  tabs: {
    marginTop: -22,
    marginHorizontal: 12,
    zIndex: 2,
    flexDirection: "row",
    backgroundColor: lightTokens.panel,
    borderWidth: 1,
    borderColor: lightTokens.line,
    borderRadius: 24,
    padding: 6,
    ...cardShadow,
  },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  tabText: { color: lightTokens.ink, fontSize: 12, fontWeight: "800", textAlign: "center" },
  section: { marginTop: 22 },
  eyebrow: {
    fontSize: 11,
    lineHeight: 17,
    color: lightTokens.saffronInk,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  h2: {
    fontSize: 18,
    lineHeight: 27,
    fontWeight: "700",
    color: lightTokens.ink,
  },
  stack: { marginTop: 12, gap: 10 },
  way: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    width: "100%",
    backgroundColor: lightTokens.panel,
    borderWidth: 1,
    borderColor: lightTokens.line,
    borderRadius: 24,
    ...cardShadow,
  },
  listIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  wayBody: { flex: 1, minWidth: 0, gap: 2 },
  wayTag: { fontSize: 11, lineHeight: 16.5, fontWeight: "700", color: lightTokens.muted },
  wayTitle: { fontSize: 16, lineHeight: 24, fontWeight: "700", color: lightTokens.ink },
  waySub: { fontSize: 12, lineHeight: 18, color: lightTokens.muted },
  go: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: lightTokens.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  have: {
    marginTop: 22,
    padding: 16,
    alignItems: "center",
    backgroundColor: lightTokens.panel,
    borderWidth: 1,
    borderColor: lightTokens.line,
    borderRadius: 24,
    ...cardShadow,
  },
  haveTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "700",
    color: lightTokens.ink,
    marginBottom: 12,
    textAlign: "center",
  },
  two: { flexDirection: "row", gap: 10, width: "100%" },
  twoBtn: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primary: { backgroundColor: lightTokens.solid, borderWidth: 1, borderColor: lightTokens.solid },
  primaryText: { color: lightTokens.onSolid, fontSize: 13, fontWeight: "700", textAlign: "center", lineHeight: 15.6 },
  soft: { backgroundColor: lightTokens.brandSoft, borderWidth: 1, borderColor: "transparent" },
  softText: { color: lightTokens.brandDeep, fontSize: 13, fontWeight: "700", textAlign: "center", lineHeight: 15.6 },
  invite: {
    marginTop: 10,
    height: 48,
    width: "100%",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  inviteText: { color: lightTokens.brand, fontSize: 14, fontWeight: "700", textAlign: "center" },
  foot: {
    textAlign: "center",
    fontSize: 10,
    letterSpacing: 2,
    textTransform: "uppercase",
    color: lightTokens.muted,
    marginTop: 22,
    marginBottom: 4,
    fontWeight: "700",
  },
  pressed: { transform: [{ scale: 0.96 }] },
});
