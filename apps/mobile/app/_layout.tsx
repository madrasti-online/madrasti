import {
  BricolageGrotesque_700Bold,
  useFonts as useDisplayFonts,
} from "@expo-google-fonts/bricolage-grotesque";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts as useBodyFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  useFonts as useArabicFonts,
} from "@expo-google-fonts/ibm-plex-sans-arabic";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeOut } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { AndroidBackBridge } from "../src/components/AndroidBackBridge";
import { AppErrorBoundary } from "../src/components/AppErrorBoundary";
import { BootSplash, splashColors } from "../src/components/BootSplash";
import { I18nProvider } from "../src/i18n";
import { getOnboardingDoneCached, loadOnboardingDone, subscribeBootAfterOnboarding } from "../src/onboarding/storage";
import { installGlobalFonts } from "../src/theme/fonts";
import { KidsThemeProvider } from "../src/theme/KidsThemeContext";
import { ThemeProvider, useTheme } from "../src/theme/ThemeContext";

/** LiveKit registerGlobals runs lazily in LiveClassRoomNative — never at app boot (native crash risk). */

installGlobalFonts();

SplashScreen.preventAutoHideAsync().catch(() => {
  /* already hidden / unavailable in some environments */
});

function RootNavigator() {
  const { colors: themeColors } = useTheme();
  const { ready, user } = useAuth();
  const [displayLoaded] = useDisplayFonts({ BricolageGrotesque_700Bold });
  const [bodyLoaded] = useBodyFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const [arabicLoaded] = useArabicFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });
  const [onboardingReady, setOnboardingReady] = useState(false);
  const fontsReady = displayLoaded && bodyLoaded && arabicLoaded;
  const appReady = ready && fontsReady && onboardingReady;

  const [nativeHidden, setNativeHidden] = useState(false);
  const [showBoot, setShowBoot] = useState(false);
  const [minBootElapsed, setMinBootElapsed] = useState(false);
  const bootStarted = useRef(false);
  const bootTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Match the design splash: the bar fills in 2.2s, then the screen can leave. */
  const MIN_BOOT_MS = 2400;

  const startBoot = useCallback(() => {
    if (bootTimer.current) clearTimeout(bootTimer.current);
    bootStarted.current = true;
    setMinBootElapsed(false);
    setShowBoot(true);
    bootTimer.current = setTimeout(() => setMinBootElapsed(true), MIN_BOOT_MS);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadOnboardingDone().finally(() => {
      if (!cancelled) setOnboardingReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const hideNativeSplash = useCallback(() => {
    if (nativeHidden) return;
    SplashScreen.hideAsync()
      .catch(() => undefined)
      .finally(() => setNativeHidden(true));
  }, [nativeHidden]);

  useEffect(() => {
    // Never leave the native splash stuck if artwork callbacks miss.
    const t = setTimeout(hideNativeSplash, 2500);
    return () => clearTimeout(t);
  }, [hideNativeSplash]);

  useEffect(() => {
    if (!onboardingReady || !fontsReady || !ready) return;
    const needsOnboarding = getOnboardingDoneCached() === false && !user;
    if (needsOnboarding) {
      hideNativeSplash();
      return;
    }
    if (bootStarted.current) return;
    startBoot();
  }, [fontsReady, hideNativeSplash, onboardingReady, ready, startBoot, user]);

  useEffect(() => subscribeBootAfterOnboarding(() => startBoot()), [startBoot]);

  useEffect(() => {
    if (!appReady || !showBoot || !minBootElapsed) return;
    const t = setTimeout(() => setShowBoot(false), 280);
    return () => clearTimeout(t);
  }, [appReady, minBootElapsed, showBoot]);

  return (
    <View style={styles.shell}>
      {appReady ? (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: themeColors.bg } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(app)" />
        </Stack>
      ) : null}

      {showBoot ? (
        <Animated.View
          style={styles.bootLayer}
          exiting={FadeOut.duration(380)}
          pointerEvents={appReady ? "none" : "auto"}
        >
          <BootSplash onArtworkReady={hideNativeSplash} onSkip={() => setShowBoot(false)} />
        </Animated.View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppErrorBoundary>
          <ThemeProvider>
            <I18nProvider>
              <AuthProvider>
                <KidsThemeProvider>
                  <RootNavigator />
                  <AndroidBackBridge />
                </KidsThemeProvider>
              </AuthProvider>
            </I18nProvider>
          </ThemeProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: splashColors.background,
  },
  bootLayer: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
  },
});
