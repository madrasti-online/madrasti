import { Image } from "expo-image";
import React, { useEffect } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

const LOGO = require("../../assets/madrasti-logo.png");

/** Brand splash palette — white ground, teal + gold accents (icon language). */
export const splashColors = {
  background: "#FFFFFF",
  teal: "#11818F",
  navy: "#0E3A47",
  gold: "#E5B445",
  select: "#E4C04A",
  onSelect: "#3D3114",
  muted: "#6B818A",
  line: "#E4E7EA",
  peach: "#BCE0E2",
  mist: "#E8F4F6",
} as const;

const BAR_MS = 2200;

type BootSplashProps = {
  onArtworkReady?: () => void;
  onSkip?: () => void;
};

/**
 * Design splash: green wordmark pops in, two rings pulse, the name rises,
 * and a bar fills from the left. Tap skips.
 */
export function BootSplash({ onArtworkReady, onSkip }: BootSplashProps) {
  const logoScale = useSharedValue(0.6);
  const logoOpacity = useSharedValue(0);
  const nameY = useSharedValue(14);
  const nameOpacity = useSharedValue(0);
  const bar = useSharedValue(0);
  const ring1 = useSharedValue(0);
  const ring2 = useSharedValue(0);

  useEffect(() => {
    let reduced = false;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (cancelled) return;
      reduced = value;
      if (reduced) {
        logoScale.value = 1;
        logoOpacity.value = 1;
        nameY.value = 0;
        nameOpacity.value = 1;
        bar.value = 1;
        return;
      }
      logoScale.value = withTiming(1, { duration: 900, easing: Easing.bezier(0.2, 1.4, 0.3, 1) });
      logoOpacity.value = withTiming(1, { duration: 900 });
      nameY.value = withDelay(600, withTiming(0, { duration: 600, easing: Easing.out(Easing.cubic) }));
      nameOpacity.value = withDelay(600, withTiming(1, { duration: 600 }));
      bar.value = withTiming(1, { duration: BAR_MS, easing: Easing.out(Easing.cubic) });
      ring1.value = withDelay(
        400,
        withRepeat(withTiming(1, { duration: 2000, easing: Easing.out(Easing.cubic) }), -1, false),
      );
      ring2.value = withDelay(
        1500,
        withRepeat(withTiming(1, { duration: 2000, easing: Easing.out(Easing.cubic) }), -1, false),
      );
    });
    const ready = setTimeout(() => onArtworkReady?.(), 80);
    return () => {
      cancelled = true;
      clearTimeout(ready);
    };
  }, [bar, logoOpacity, logoScale, nameOpacity, nameY, onArtworkReady, ring1, ring2]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: nameOpacity.value,
    transform: [{ translateY: nameY.value }],
  }));
  const barStyle = useAnimatedStyle(() => ({
    width: `${Math.max(0, Math.min(1, bar.value)) * 100}%`,
  }));
  const ringA = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - ring1.value),
    borderColor: splashColors.select,
    transform: [{ scale: 1.15 + ring1.value * 0.55 }],
  }));
  const ringB = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - ring2.value),
    borderColor: splashColors.teal,
    transform: [{ scale: 1.15 + ring2.value * 0.55 }],
  }));

  return (
    <Pressable style={styles.root} onPress={onSkip} accessibilityRole="button" accessibilityLabel="Continue">
      <View style={styles.logoWrap}>
        <Animated.View style={[styles.ring, ringA]} />
        <Animated.View style={[styles.ring, ringB]} />
        <Animated.View style={logoStyle}>
          <Image
            source={LOGO}
            style={styles.logo}
            contentFit="contain"
            onLoad={() => onArtworkReady?.()}
            onError={() => onArtworkReady?.()}
            priority="high"
            transition={0}
          />
        </Animated.View>
      </View>
      <Animated.Text style={[styles.name, nameStyle]}>madrasti.online</Animated.Text>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, barStyle]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: splashColors.background,
    alignItems: "center",
    justifyContent: "center",
    gap: 22,
  },
  logoWrap: {
    width: 180,
    height: 180,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    borderWidth: 2,
  },
  logo: { width: 150, height: 150 },
  name: {
    fontWeight: "700",
    letterSpacing: 1.2,
    color: splashColors.navy,
    fontSize: 16,
  },
  track: {
    width: 120,
    height: 4,
    borderRadius: 4,
    backgroundColor: splashColors.line,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: splashColors.select,
  },
});
