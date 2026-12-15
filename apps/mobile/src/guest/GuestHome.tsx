import { ArrowRight, BookOpen, ChevronRight, Compass, CreditCard, MapPin, QrCode, Sparkles } from "lucide-react-native";
import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";
import type { GuestTab } from "./GuestShell";

type Props = { onTab: (tab: GuestTab) => void; onPlans: () => void };

export function GuestHome({ onTab, onPlans }: Props) {
  const { t, isRtl } = useI18n();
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
  const Chev = isRtl ? ChevronRight : ChevronRight;

  const doors: {
    key: string;
    tab?: GuestTab;
    plans?: boolean;
    tag: string;
    title: string;
    sub: string;
    letter: string;
    icon: typeof MapPin;
    tint: string;
    ink: string;
  }[] = [
    { key: "search", tab: "search", tag: t("guest.schools_tag"), title: t("guest.schools_title"), sub: t("guest.schools_sub"), letter: "م", icon: MapPin, tint: lightTokens.brandSoft, ink: lightTokens.brand },
    { key: "learn", tab: "learn", tag: t("guest.arabic_tag"), title: t("guest.arabic_title"), sub: t("guest.arabic_sub"), letter: "ع", icon: BookOpen, tint: lightTokens.saffronSoft, ink: lightTokens.saffronInk },
    { key: "quran", tab: "quran", tag: t("guest.quran_tag"), title: t("guest.quran_title"), sub: t("guest.quran_sub"), letter: "ق", icon: Sparkles, tint: lightTokens.goodSoft, ink: lightTokens.good },
    { key: "plans", plans: true, tag: t("guest.plans_tag"), title: t("guest.plans_title"), sub: t("guest.plans_sub"), letter: "£", icon: CreditCard, tint: lightTokens.skySoft, ink: lightTokens.sky },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.hero}>
        <Animated.Text style={[styles.dad, { transform: [{ translateY: rise }] }]}>ض</Animated.Text>
        <Animated.View style={[styles.orbit, { transform: [{ rotate: turn }] }]}>
          <View style={styles.orbitIcon}>
            <BookOpen size={16} color={lightTokens.onSelect} />
          </View>
        </Animated.View>
        <Animated.View style={[styles.spark, { transform: [{ translateY: rise }] }]}>
          <Sparkles size={16} color={lightTokens.saffron} />
        </Animated.View>
        <View style={styles.heroCopy}>
          <View style={styles.pill}>
            <Sparkles size={12} color={lightTokens.saffron} />
            <Text style={styles.pillText}>{t("guest.welcome")}</Text>
          </View>
          <Text style={styles.heroTitle}>{t("guest.hero_title")}</Text>
          <Text style={styles.heroSub}>{t("guest.hero_sub")}</Text>
          <Pressable onPress={() => onTab("search")} style={styles.goldBtn}>
            <Text style={styles.goldBtnText}>{t("guest.start")}</Text>
            <ArrowRight size={14} color={lightTokens.onSelect} style={isRtl ? { transform: [{ scaleX: -1 }] } : undefined} />
          </Pressable>
        </View>
      </View>

      <View style={styles.quick}>
        {(
          [
            ["search", Compass, "guest.discover"],
            ["learn", BookOpen, "guest.practise"],
            ["quran", Sparkles, "guest.memorise"],
          ] as const
        ).map(([tab, Icon, key]) => (
          <Pressable key={tab} onPress={() => onTab(tab)} style={styles.quickBtn}>
            <Icon size={14} color={lightTokens.brand} />
            <Text style={styles.quickText}>{t(key)}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.kicker}>{t("guest.three")}</Text>
      <Text style={styles.section}>{t("guest.today")}</Text>
      {doors.map((door) => {
        const Icon = door.icon;
        return (
          <Pressable
            key={door.key}
            onPress={() => {
              if (door.plans) onPlans();
              else if (door.tab) onTab(door.tab);
            }}
            style={styles.card}
          >
            <View style={[styles.cardIcon, { backgroundColor: door.tint }]}>
              <Icon size={20} color={door.ink} />
            </View>
            <View style={styles.cardCopy}>
              <Text style={styles.cardTag}>{door.tag}</Text>
              <Text style={styles.cardTitle}>{door.title}</Text>
              <Text style={styles.cardSub} numberOfLines={2}>{door.sub}</Text>
            </View>
            <View style={styles.chev}>
              <Chev size={16} color={lightTokens.onBrand} style={isRtl ? { transform: [{ scaleX: -1 }] } : undefined} />
            </View>
          </Pressable>
        );
      })}

      <View style={styles.accountBox}>
        <Text style={styles.accountTitle}>{t("guest.have_account")}</Text>
        <View style={styles.accountRow}>
          <Pressable onPress={() => router.push("/(auth)/login")} style={styles.primary}>
            <Text style={styles.primaryText}>{t("guest.sign_in")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/(auth)/login?next=school")} style={styles.secondary}>
            <QrCode size={14} color={lightTokens.brand} />
            <Text style={styles.secondaryText}>{t("guest.school_invite")}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={styles.footer}>MADRASTI · LEARN WITH PURPOSE</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  hero: {
    minHeight: 212,
    borderRadius: 26,
    backgroundColor: lightTokens.brand,
    padding: 16,
    overflow: "hidden",
  },
  dad: {
    position: "absolute",
    right: 8,
    top: 28,
    fontSize: 92,
    lineHeight: 110,
    color: "rgba(255,255,255,0.16)",
    fontFamily: "IBMPlexSansArabic_700Bold",
  },
  orbit: {
    position: "absolute",
    right: 18,
    top: 36,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.35)",
  },
  orbitIcon: {
    position: "absolute",
    top: -12,
    left: 46,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: lightTokens.saffron,
    alignItems: "center",
    justifyContent: "center",
  },
  spark: { position: "absolute", right: 18, top: 12 },
  heroCopy: { maxWidth: "68%", gap: 8 },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  heroTitle: { color: "#fff", fontSize: 22, fontWeight: "800", lineHeight: 28 },
  heroSub: { color: "rgba(255,255,255,0.82)", fontSize: 12, lineHeight: 18 },
  goldBtn: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: lightTokens.select,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  goldBtnText: { color: lightTokens.onSelect, fontSize: 12, fontWeight: "800" },
  quick: {
    marginTop: -22,
    marginHorizontal: 10,
    flexDirection: "row",
    backgroundColor: lightTokens.panel,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: lightTokens.line,
    padding: 4,
  },
  quickBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 8 },
  quickText: { color: lightTokens.ink, fontSize: 11, fontWeight: "700" },
  kicker: { marginTop: 8, fontSize: 10, fontWeight: "800", letterSpacing: 1, color: lightTokens.saffronInk },
  section: { fontSize: 20, fontWeight: "700", color: lightTokens.ink },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    padding: 12,
    overflow: "hidden",
  },
  watermark: {
    position: "absolute",
    right: 8,
    bottom: -18,
    fontSize: 64,
    color: "rgba(7,35,42,0.05)",
    fontFamily: "IBMPlexSansArabic_700Bold",
  },
  cardIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cardCopy: { flex: 1, minWidth: 0 },
  cardTag: { fontSize: 9, fontWeight: "800", letterSpacing: 0.6, color: lightTokens.muted },
  cardTitle: { fontSize: 15, fontWeight: "700", color: lightTokens.ink },
  cardSub: { fontSize: 11, color: lightTokens.muted },
  chev: { width: 28, height: 28, borderRadius: 14, backgroundColor: lightTokens.brand, alignItems: "center", justifyContent: "center" },
  accountBox: { borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 10 },
  accountTitle: { textAlign: "center", fontWeight: "700", color: lightTokens.ink },
  accountRow: { flexDirection: "row", gap: 8 },
  primary: { flex: 1, backgroundColor: lightTokens.brand, borderRadius: 16, paddingVertical: 12, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  secondary: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.brandSoft,
    paddingVertical: 12,
  },
  secondaryText: { color: lightTokens.brand, fontWeight: "800", fontSize: 12 },
  footer: { textAlign: "center", marginTop: 8, fontSize: 9, letterSpacing: 1.4, color: lightTokens.muted, fontWeight: "700" },
});
