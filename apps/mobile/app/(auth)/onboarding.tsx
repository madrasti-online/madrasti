import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../src/auth/AuthContext";
import { BrandWordmark } from "../../src/components/BrandWordmark";
import { splashColors } from "../../src/components/BootSplash";
import { completeOnboarding, requestBootAfterOnboarding } from "../../src/onboarding/storage";
import { selfStudyApi } from "../../src/api/selfStudy";
import { getApiBaseUrl } from "../../src/api/config";

const SLIDES = [
  {
    key: "school",
    en: "One school, one app",
    ar: "مدرسة واحدة، تطبيق واحد",
    body: "Connecting parents, teachers, students and tutors in one place.",
    bodyAr: "نجمع أولياء الأمور والمعلمين والطلاب والمدرسين الخصوصيين في مكان واحد.",
    image: require("../../assets/onboarding/online-class.jpg"),
  },
  {
    key: "learn",
    en: "Learn anywhere",
    ar: "تعلّم أينما كنت",
    body: "Join live classes, explore interactive lessons and complete your homework.",
    bodyAr: "انضم إلى الدروس المباشرة، واستكشف الدروس التفاعلية، وأنجز واجباتك.",
    image: require("../../assets/onboarding/learn-anywhere.jpg"),
  },
  {
    key: "grow",
    en: "Grow together",
    ar: "نتقدّم معاً",
    body: "Track attendance, celebrate achievements and follow learning and Quran memorisation progress.",
    bodyAr: "تابع الحضور، واحتفل بالإنجازات، وراقب التقدّم في التعلّم وحفظ القرآن الكريم.",
    image: require("../../assets/onboarding/grow-together.jpg"),
  },
] as const;

function SlideArt({ source }: { source: number }) {
  const rise = useSharedValue(0);
  const float = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    rise.value = 0;
    rise.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (cancelled || enabled) return;
      float.value = withRepeat(withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.sin) }), -1, true);
      spin.value = withRepeat(withTiming(360, { duration: 22000, easing: Easing.linear }), -1, false);
    });
    return () => {
      cancelled = true;
    };
  }, [float, rise, spin, source]);

  const orbitStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + rise.value * 0.65,
    transform: [{ rotate: `${spin.value}deg` }, { scale: 0.92 + rise.value * 0.08 }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    opacity: rise.value,
    transform: [
      { translateY: (1 - rise.value) * 16 + float.value * -8 },
      { scale: 0.9 + rise.value * 0.1 },
    ],
  }));

  return (
    <View style={styles.art}>
      <Animated.View style={[styles.orbit, orbitStyle]} />
      <Animated.View style={iconStyle}>
        <Image source={source} style={styles.icon} contentFit="contain" />
      </Animated.View>
    </View>
  );
}

export default function OnboardingScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [showAssessment, setShowAssessment] = useState(false);
  const slide = SLIDES[index] ?? SLIDES[0];
  const last = index >= SLIDES.length - 1;
  const enter = useSharedValue(0);
  const dir = useSharedValue(1);

  useEffect(() => {
    let cancelled = false;
    void selfStudyApi
      .publicStatus()
      .then((s) => {
        if (!cancelled) setShowAssessment(Boolean(s.module_enabled && s.public_assessment_enabled));
      })
      .catch(() => {
        if (!cancelled) setShowAssessment(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    enter.value = withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [enter]);

  const go = useCallback(
    (next: number) => {
      dir.value = next > index ? 1 : -1;
      enter.value = 0;
      enter.value = withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) });
      setIndex(next);
    },
    [dir, enter, index],
  );

  const finish = useCallback(async () => {
    await completeOnboarding();
    requestBootAfterOnboarding();
    router.replace("/(auth)/login");
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android" || index === 0) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      go(index - 1);
      return true;
    });
    return () => sub.remove();
  }, [go, index]);

  const copyStyle = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateX: (1 - enter.value) * 36 * dir.value }],
  }));

  if (user) return <Redirect href="/(app)" />;

  return (
    <View style={[styles.root, { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 16) }]}>
      <View style={styles.topBar}>
        {!last ? (
          <Pressable
            onPress={() => void finish()}
            hitSlop={10}
            style={({ pressed }) => [styles.skipHit, pressed && styles.skipHover]}
            accessibilityRole="button"
            accessibilityLabel="Skip"
          >
            <Text style={styles.skipEn}>Skip</Text>
          </Pressable>
        ) : (
          <View style={styles.skipHit} />
        )}
        <View style={styles.brandSlot}>
          <BrandWordmark align="center" />
        </View>
        {!last ? (
          <Pressable
            onPress={() => void finish()}
            hitSlop={10}
            style={({ pressed }) => [styles.skipHit, styles.skipHitEnd, pressed && styles.skipHover]}
            accessibilityRole="button"
            accessibilityLabel="تخطي"
          >
            <Text style={styles.skipAr}>تخطي</Text>
          </Pressable>
        ) : (
          <View style={styles.skipHit} />
        )}
      </View>

      <View style={styles.slide}>
        <SlideArt key={slide.key} source={slide.image} />
        <Animated.View key={`copy-${slide.key}`} style={copyStyle}>
          <Text style={styles.title}>{slide.en}</Text>
          <Text style={styles.titleAr}>{slide.ar}</Text>
          <Text style={styles.body}>{slide.body}</Text>
          <Text style={styles.bodyAr}>{slide.bodyAr}</Text>
        </Animated.View>
      </View>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((item, i) => (
            <View key={item.key} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
        {showAssessment && last ? (
          <Pressable
            onPress={() => {
              // Hub assessment page — same app ecosystem, no new subdomain
              const hub =
                getApiBaseUrl().includes("127.0.0.1") || getApiBaseUrl().includes("localhost")
                  ? "http://127.0.0.1:5173"
                  : "https://madrasti.online";
              void Linking.openURL(`${hub}/self-study/assessment`);
            }}
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed, { marginBottom: 10, alignSelf: "stretch" }]}
            accessibilityRole="button"
            accessibilityLabel="Free Assessment اختبار مجاني"
          >
            <View style={styles.secondaryRow}>
              <Text style={styles.secondaryEn}>Free Assessment</Text>
              <Text style={styles.secondarySep}>·</Text>
              <Text style={styles.secondaryAr}>اختبار مجاني</Text>
            </View>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => (last ? void finish() : go(index + 1))}
          style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={last ? "Get started ابدأ الآن" : "Next التالي"}
        >
          <View style={styles.ctaRow}>
            <Text style={styles.ctaEn}>{last ? "Get started" : "Next"}</Text>
            <Text style={styles.ctaSep}>·</Text>
            <Text style={styles.ctaAr}>{last ? "ابدأ الآن" : "التالي"}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: splashColors.background,
    paddingHorizontal: 24,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    gap: 8,
  },
  skipHit: {
    width: 72,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 12,
    justifyContent: "center",
  },
  skipHitEnd: {
    alignItems: "flex-end",
  },
  brandSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  skipHover: {
    opacity: 0.45,
    backgroundColor: "rgba(17,129,143,0.06)",
  },
  skipEn: {
    fontFamily: "PlusJakartaSans_600SemiBold",
    fontSize: 14,
    color: splashColors.muted,
  },
  skipAr: {
    fontSize: 14,
    fontWeight: "600",
    color: splashColors.muted,
    writingDirection: "rtl",
  },
  slide: { flex: 1, alignItems: "center", justifyContent: "center" },
  art: {
    width: 250,
    height: 250,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  orbit: {
    position: "absolute",
    width: 236,
    height: 236,
    borderRadius: 118,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(17,129,143,0.4)",
  },
  icon: { width: 210, height: 210 },
  title: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.6,
    textAlign: "center",
    color: splashColors.navy,
    marginTop: 18,
  },
  titleAr: {
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    color: splashColors.teal,
    writingDirection: "rtl",
    marginTop: 4,
  },
  body: {
    fontFamily: "PlusJakartaSans_400Regular",
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
    color: splashColors.muted,
    marginTop: 10,
    maxWidth: 340,
  },
  bodyAr: {
    fontSize: 15,
    lineHeight: 24,
    textAlign: "center",
    color: splashColors.muted,
    writingDirection: "rtl",
    marginTop: 6,
    maxWidth: 340,
  },
  footer: { gap: 16, alignItems: "stretch", width: "100%" },
  dots: { flexDirection: "row", gap: 8, alignItems: "center", alignSelf: "center" },
  dot: { width: 8, height: 8, borderRadius: 8, backgroundColor: splashColors.line },
  dotOn: { width: 26, backgroundColor: splashColors.select },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: splashColors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  secondaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryEn: { fontWeight: "800", fontSize: 14, color: splashColors.navy },
  secondarySep: {
    fontWeight: "700",
    fontSize: 14,
    color: splashColors.navy,
    opacity: 0.45,
  },
  secondaryAr: {
    fontWeight: "700",
    fontSize: 14,
    color: splashColors.teal,
    writingDirection: "rtl",
  },
  cta: {
    alignSelf: "stretch",
    width: "100%",
    minHeight: 54,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: splashColors.select,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaEn: { fontWeight: "800", fontSize: 16, color: splashColors.onSelect },
  ctaSep: {
    fontWeight: "700",
    fontSize: 16,
    color: splashColors.onSelect,
    opacity: 0.55,
  },
  ctaAr: {
    fontWeight: "700",
    fontSize: 16,
    color: splashColors.onSelect,
    writingDirection: "rtl",
  },
  pressed: { transform: [{ scale: 0.98 }] },
});
