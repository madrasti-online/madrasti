import {
  BricolageGrotesque_700Bold,
  useFonts as useDisplayFonts,
} from "@expo-google-fonts/bricolage-grotesque";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts as useBodyFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { FadeOut } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "../src/auth/AuthContext";
import { AndroidBackBridge } from "../src/components/AndroidBackBridge";
import { BootSplash, splashColors } from "../src/components/BootSplash";
import { I18nProvider } from "../src/i18n";
import { loadOnboardingDone } from "../src/onboarding/storage";
import { colors } from "../src/theme/colors";

// LiveKit WebRTC globals — required before any Room is created (native builds only).
if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@livekit/react-native").registerGlobals();
  } catch {
    /* Expo Go / web without native module */
  }
}

SplashScreen.preventAutoHideAsync().catch(() => {
  /* already hidden / unavailable in some environments */
});

function RootNavigator() {
  const { ready } = useAuth();
  const [displayLoaded] = useDisplayFonts({ BricolageGrotesque_700Bold });
  const [bodyLoaded] = useBodyFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  const [onboardingReady, setOnboardingReady] = useState(false);
  const fontsReady = displayLoaded && bodyLoaded;
  const appReady = ready && fontsReady && onboardingReady;

  const [nativeHidden, setNativeHidden] = useState(false);
  const [showBoot, setShowBoot] = useState(true);
  const [minBootElapsed, setMinBootElapsed] = useState(false);
  /** Keep branded boot splash visible for a few seconds even on fast loads. */
  const MIN_BOOT_MS = 3500;

  useEffect(() => {
    let cancelled = false;
    void loadOnboardingDone().finally(() => {
      if (!cancelled) setOnboardingReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setMinBootElapsed(true), MIN_BOOT_MS);
    return () => clearTimeout(t);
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
    if (!appReady || !minBootElapsed) return;
    const t = setTimeout(() => setShowBoot(false), 280);
    return () => clearTimeout(t);
  }, [appReady, minBootElapsed]);

  return (
    <View style={styles.shell}>
      {appReady ? (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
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
          <BootSplash onArtworkReady={hideNativeSplash} />
        </Animated.View>
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <AuthProvider>
            <RootNavigator />
            <AndroidBackBridge />
          </AuthProvider>
        </I18nProvider>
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
