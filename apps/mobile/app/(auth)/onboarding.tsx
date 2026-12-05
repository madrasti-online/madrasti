import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, BackHandler, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../src/auth/AuthContext";
import { splashColors } from "../../src/components/BootSplash";
import { completeOnboarding, requestBootAfterOnboarding } from "../../src/onboarding/storage";

const LOGO = require("../../assets/madrasti-logo.png");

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
  const slide = SLIDES[index] ?? SLIDES[0];
  const last = index >= SLIDES.length - 1;
  const enter = useSharedValue(0);
  const dir = useSharedValue(1);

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
      <View style={styles.top}>
        <Image source={LOGO} style={styles.logo} contentFit="contain" />
        {last ? (
          <View style={styles.skipSpacer} />
        ) : (
          <Pressable onPress={() => void finish()} hitSlop={12} accessibilityRole="button">
            <Text style={styles.skip}>Skip · تخطي</Text>
          </Pressable>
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
        <View style={styles.actions}>
          {index > 0 ? (
            <Pressable
              onPress={() => go(index - 1)}
              style={({ pressed }) => [styles.back, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.backLabel}>Back · رجوع</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => (last ? void finish() : go(index + 1))}
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.ctaLabel}>{last ? "Get started · ابدأ الآن" : "Next · التالي"}</Text>
          </Pressable>
        </View>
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
  top: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logo: { height: 40, width: 92 },
  skipSpacer: { width: 88 },
  skip: { fontSize: 13, fontWeight: "700", color: splashColors.muted },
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
  footer: { gap: 16, alignItems: "center" },
  dots: { flexDirection: "row", gap: 8, alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 8, backgroundColor: splashColors.line },
  dotOn: { width: 26, backgroundColor: splashColors.select },
  actions: { flexDirection: "row", gap: 10, width: "100%" },
  back: {
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: splashColors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  backLabel: { fontWeight: "800", fontSize: 15, color: splashColors.navy },
  cta: {
    flex: 1,
    height: 54,
    borderRadius: 18,
    backgroundColor: splashColors.select,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaLabel: { fontWeight: "800", fontSize: 16, color: splashColors.onSelect },
  pressed: { transform: [{ scale: 0.98 }] },
});
