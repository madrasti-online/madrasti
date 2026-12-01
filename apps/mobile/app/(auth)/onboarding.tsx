import { Image } from "expo-image";
import { Redirect, router } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import {
  Dimensions,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../src/auth/AuthContext";
import { OnboardingDecor } from "../../src/components/OnboardingDecor";
import { splashColors } from "../../src/components/BootSplash";
import { useI18n } from "../../src/i18n";
import { completeOnboarding } from "../../src/onboarding/storage";
import { radius, space } from "../../src/theme/spacing";

const { width: SCREEN_W } = Dimensions.get("window");

const SLIDES = [
  {
    key: "1",
    titleKey: "onboarding.1.title",
    bodyKey: "onboarding.1.body",
    art: require("../../assets/onboarding/illustration_1_discover_schools.png"),
  },
  {
    key: "2",
    titleKey: "onboarding.2.title",
    bodyKey: "onboarding.2.body",
    art: require("../../assets/onboarding/illustration_2_school_management.png"),
  },
  {
    key: "3",
    titleKey: "onboarding.3.title",
    bodyKey: "onboarding.3.body",
    art: require("../../assets/onboarding/illustration_3_learning_ecosystem.png"),
  },
] as const;

export default function OnboardingScreen() {
  const { user } = useAuth();
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);
  const [index, setIndex] = useState(0);
  const last = index >= SLIDES.length - 1;

  const finish = useCallback(async () => {
    await completeOnboarding();
    router.replace("/(auth)/login");
  }, []);

  const goNext = useCallback(() => {
    if (last) {
      void finish();
      return;
    }
    listRef.current?.scrollToIndex({ index: index + 1, animated: true });
  }, [finish, index, last]);

  const goBack = useCallback(() => {
    if (index <= 0) return;
    listRef.current?.scrollToIndex({ index: index - 1, animated: true });
  }, [index]);

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const next = Math.round(x / SCREEN_W);
    if (next !== index) setIndex(next);
  };

  if (user) return <Redirect href="/(app)" />;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) }]}>
      <OnboardingDecor />

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        onMomentumScrollEnd={onMomentumEnd}
        renderItem={({ item }) => (
          <View style={styles.page}>
            <View style={styles.artWrap}>
              <Image source={item.art} style={styles.art} contentFit="contain" transition={0} />
            </View>
            <Text style={styles.title}>{t(item.titleKey)}</Text>
            <Text style={styles.body}>{t(item.bodyKey)}</Text>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((slide, i) => (
            <View key={slide.key} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>

        <View style={[styles.actions, isRtl && styles.actionsRtl]}>
          {index === 0 ? (
            <Pressable onPress={() => void finish()} hitSlop={12} accessibilityRole="button">
              <Text style={styles.skip}>{t("onboarding.skip")}</Text>
            </Pressable>
          ) : (
            <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button">
              <Text style={styles.skip}>{t("onboarding.back")}</Text>
            </Pressable>
          )}

          <Pressable
            onPress={goNext}
            style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
            accessibilityRole="button"
          >
            <Text style={styles.ctaLabel}>{last ? t("onboarding.get_started") : t("onboarding.next")}</Text>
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
  },
  page: {
    width: SCREEN_W,
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: "center",
  },
  artWrap: {
    height: "46%",
    maxHeight: 360,
    minHeight: 220,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.xl,
  },
  art: {
    width: "100%",
    height: "100%",
  },
  title: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 26,
    lineHeight: 32,
    textAlign: "center",
    color: splashColors.navy,
    marginBottom: space.sm,
  },
  body: {
    fontFamily: "PlusJakartaSans_400Regular",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
    color: "#6B818A",
    paddingHorizontal: 8,
  },
  footer: {
    paddingHorizontal: 24,
    gap: space.lg,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#D5E3E5",
  },
  dotActive: {
    backgroundColor: splashColors.teal,
    width: 10,
    height: 10,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.md,
  },
  actionsRtl: {
    flexDirection: "row-reverse",
  },
  skip: {
    fontFamily: "PlusJakartaSans_600SemiBold",
    fontSize: 15,
    color: "#9AA9AE",
    paddingVertical: 12,
    minWidth: 64,
  },
  cta: {
    flexGrow: 1,
    maxWidth: 220,
    backgroundColor: splashColors.teal,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaLabel: {
    fontFamily: "PlusJakartaSans_700Bold",
    fontSize: 16,
    color: "#FFFFFF",
  },
});
