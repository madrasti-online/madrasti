import { Image } from "expo-image";
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { SvgXml } from "react-native-svg";

const LOGO_LOCKUP = require("../../assets/splash/logo-lockup-boot.png");

/** Brand splash palette — white ground, teal + gold accents (icon language). */
export const splashColors = {
  background: "#FFFFFF",
  teal: "#11818F",
  navy: "#0E3A47",
  gold: "#E5B445",
  muted: "#6B818A",
  peach: "#BCE0E2",
  mist: "#E8F4F6",
} as const;

const CORNER_TL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 260" fill="none">
  <path d="M0 0 L280 0 C250 70, 175 75, 135 125 C95 175, 80 230, 0 245 Z" fill="#BCE0E2"/>
  <path d="M292 0 C262 82, 185 88, 145 138 C105 188, 88 242, 0 256" stroke="#D9B675" stroke-width="2" fill="none"/>
</svg>`;

const CORNER_BR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 260" fill="none">
  <path d="M320 260 L40 260 C75 190, 155 195, 195 140 C235 85, 255 30, 320 15 Z" fill="#D9B675" fill-opacity="0.78"/>
  <path d="M160 260 C175 215, 225 210, 260 175 C285 150, 300 110, 320 95" fill="#F2C4AE" fill-opacity="0.85"/>
</svg>`;

const OPEN_BOOK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" fill="none">
  <g stroke="#7A9BA3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M60 22 C45 14, 22 14, 10 20 L10 74 C22 68, 45 68, 60 76 C75 68, 98 68, 110 74 L110 20 C98 14, 75 14, 60 22 Z" fill="#FFFFFF"/>
    <line x1="60" y1="22" x2="60" y2="76"/>
    <path d="M18 30 C30 26, 44 27, 52 32" stroke-opacity="0.55"/>
    <path d="M18 42 C30 38, 44 39, 52 44" stroke-opacity="0.55"/>
    <path d="M18 54 C30 50, 44 51, 52 56" stroke-opacity="0.55"/>
    <path d="M102 30 C90 26, 76 27, 68 32" stroke-opacity="0.55"/>
    <path d="M102 42 C90 38, 76 39, 68 44" stroke-opacity="0.55"/>
    <path d="M102 54 C90 50, 76 51, 68 56" stroke-opacity="0.55"/>
  </g>
</svg>`;

const FOUNTAIN_PEN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <g stroke="#7A9BA3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M32 88 L40 66 L78 28 L92 42 L54 80 L32 88 Z" fill="#FFFFFF"/>
    <path d="M78 28 L86 20 C89 17, 94 17, 97 20 L100 23 C103 26, 103 31, 100 34 L92 42"/>
    <line x1="32" y1="88" x2="48" y2="72"/>
    <circle cx="51" cy="69" r="2.5"/>
  </g>
</svg>`;

const TABLET = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 130" fill="none">
  <g stroke="#7A9BA3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="16" y="10" width="68" height="110" rx="10" fill="#FFFFFF"/>
    <rect x="23" y="20" width="54" height="84" rx="2" stroke-opacity="0.7"/>
    <circle cx="50" cy="112" r="3.5" stroke-opacity="0.8"/>
    <line x1="44" y1="15" x2="56" y2="15" stroke-opacity="0.55"/>
  </g>
</svg>`;

const CHART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  <g stroke="#7A9BA3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <line x1="18" y1="82" x2="82" y2="82"/>
    <line x1="18" y1="82" x2="18" y2="18"/>
    <polyline points="24,68 40,52 52,58 68,34 80,42" fill="none"/>
    <circle cx="40" cy="52" r="2.5" fill="#117A83" stroke="none"/>
    <circle cx="68" cy="34" r="2.5" fill="#D9B675" stroke="none"/>
  </g>
</svg>`;

const SPARKLES = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  <path d="M30 12 L34 26 L48 30 L34 34 L30 48 L26 34 L12 30 L26 26 Z" fill="#D9B675"/>
  <path d="M74 52 L76.5 61.5 L86 64 L76.5 66.5 L74 76 L71.5 66.5 L62 64 L71.5 61.5 Z" fill="#A8D5D8"/>
  <circle cx="65" cy="24" r="3.5" fill="#F2C4AE"/>
  <circle cx="24" cy="74" r="3" fill="#117A83"/>
</svg>`;

const ROSETTE_GOLD = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" fill="none">
  <g stroke="#D9B675" stroke-width="1.25" stroke-opacity="0.8">
    <circle cx="70" cy="70" r="54"/>
    <circle cx="70" cy="70" r="38"/>
    <rect x="32" y="32" width="76" height="76"/>
    <rect x="32" y="32" width="76" height="76" transform="rotate(30 70 70)"/>
    <rect x="32" y="32" width="76" height="76" transform="rotate(60 70 70)"/>
  </g>
</svg>`;

const ROSETTE_TEAL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" fill="none">
  <g stroke="#A8D5D8" stroke-width="1.25" stroke-opacity="0.85">
    <circle cx="70" cy="70" r="50"/>
    <circle cx="70" cy="70" r="34"/>
    <circle cx="70" cy="70" r="18"/>
  </g>
</svg>`;

const LOADER_RING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">
  <circle cx="50" cy="50" r="38" stroke="#E5EFF0" stroke-width="6"/>
  <path d="M50 12 A38 38 0 1 1 16 68" stroke="#117A83" stroke-width="6" stroke-linecap="round"/>
  <circle cx="50" cy="50" r="28" stroke="#D9B675" stroke-width="3"/>
</svg>`;

type BootSplashProps = {
  onArtworkReady?: () => void;
};

function Float({
  children,
  style,
  delayMs = 0,
  amp = 8,
  duration = 3000,
  rotate = 0,
}: {
  children: React.ReactNode;
  style?: object;
  delayMs?: number;
  amp?: number;
  duration?: number;
  rotate?: number;
}) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(-amp, { duration: duration / 2, easing: Easing.inOut(Easing.sin) }),
          withTiming(amp, { duration: duration / 2, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        true,
      ),
    );
  }, [amp, delayMs, duration, y]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { rotate: `${rotate}deg` }],
  }));

  return (
    <Animated.View style={[style, anim]} pointerEvents="none">
      {children}
    </Animated.View>
  );
}

/**
 * Reference-style boot: soft blobs, floating kit icons, brand lockup, live loader.
 */
export function BootSplash({ onArtworkReady }: BootSplashProps) {
  const spin = useSharedValue(0);
  const logoY = useSharedValue(0);

  useEffect(() => {
    spin.value = withRepeat(withTiming(360, { duration: 1400, easing: Easing.linear }), -1, false);
    logoY.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(5, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      true,
    );
    const t = setTimeout(() => onArtworkReady?.(), 100);
    return () => clearTimeout(t);
  }, [logoY, onArtworkReady, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));
  const logoFloat = useAnimatedStyle(() => ({
    transform: [{ translateY: logoY.value }],
  }));

  return (
    <View style={styles.root} accessibilityLabel="Madrasati loading">
      {/* Soft frame blobs — same language as the reference mock */}
      <View style={styles.cornerTL} pointerEvents="none">
        <SvgXml xml={CORNER_TL} width={210} height={175} />
      </View>
      <View style={styles.blobPeachTR} pointerEvents="none" />
      <View style={styles.blobGoldTR} pointerEvents="none" />
      <View style={styles.blobTealBL} pointerEvents="none" />
      <View style={styles.blobPeachBL} pointerEvents="none" />
      <View style={styles.cornerBR} pointerEvents="none">
        <SvgXml xml={CORNER_BR} width={230} height={180} />
      </View>

      {/* Floating kit icons around the brand */}
      <Float style={styles.iRosetteL} delayMs={0} amp={6} duration={3400}>
        <SvgXml xml={ROSETTE_GOLD} width={86} height={86} />
      </Float>
      <Float style={styles.iRosetteR} delayMs={400} amp={5} duration={3600}>
        <SvgXml xml={ROSETTE_TEAL} width={70} height={70} />
      </Float>
      <Float style={styles.iBookTL} delayMs={120} amp={9} duration={2900} rotate={-8}>
        <SvgXml xml={OPEN_BOOK} width={88} height={66} />
      </Float>
      <Float style={styles.iBookTR} delayMs={280} amp={8} duration={3100} rotate={10}>
        <SvgXml xml={OPEN_BOOK} width={78} height={58} />
      </Float>
      <Float style={styles.iTablet} delayMs={500} amp={10} duration={3300} rotate={6}>
        <SvgXml xml={TABLET} width={52} height={68} />
      </Float>
      <Float style={styles.iPen} delayMs={640} amp={9} duration={3000} rotate={-18}>
        <SvgXml xml={FOUNTAIN_PEN} width={72} height={72} />
      </Float>
      <Float style={styles.iChart} delayMs={800} amp={7} duration={3200} rotate={4}>
        <SvgXml xml={CHART} width={58} height={58} />
      </Float>
      <Float style={styles.iSpark1} delayMs={200} amp={7} duration={2400}>
        <SvgXml xml={SPARKLES} width={56} height={56} />
      </Float>
      <Float style={styles.iSpark2} delayMs={700} amp={6} duration={2600}>
        <SvgXml xml={SPARKLES} width={44} height={44} />
      </Float>
      <Float style={styles.iSpark3} delayMs={1000} amp={5} duration={2800}>
        <SvgXml xml={SPARKLES} width={36} height={36} />
      </Float>

      {/* Brand lockup image — floats slightly */}
      <View style={styles.center}>
        <Animated.View style={[styles.brand, logoFloat]}>
          <Image
            source={LOGO_LOCKUP}
            style={styles.logoLockup}
            contentFit="contain"
            onLoad={() => onArtworkReady?.()}
            onError={() => onArtworkReady?.()}
            priority="high"
            transition={0}
          />
        </Animated.View>
      </View>

      {/* Real animated loader only */}
      <View style={styles.loaderDock} pointerEvents="none">
        <Animated.View style={spinStyle}>
          <SvgXml xml={LOADER_RING} width={52} height={52} />
        </Animated.View>
        <Text style={styles.loadingLabel}>Loading...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: splashColors.background },
  cornerTL: { position: "absolute", top: 0, left: 0 },
  cornerBR: { position: "absolute", bottom: 0, right: 0 },
  blobPeachTR: {
    position: "absolute",
    top: -40,
    right: -36,
    width: 160,
    height: 160,
    borderRadius: 999,
    backgroundColor: splashColors.peach,
    opacity: 0.55,
  },
  blobGoldTR: {
    position: "absolute",
    top: 48,
    right: -56,
    width: 170,
    height: 170,
    borderRadius: 999,
    backgroundColor: splashColors.gold,
    opacity: 0.38,
  },
  blobTealBL: {
    position: "absolute",
    bottom: 120,
    left: -70,
    width: 150,
    height: 150,
    borderRadius: 999,
    backgroundColor: splashColors.mist,
    opacity: 0.7,
  },
  blobPeachBL: {
    position: "absolute",
    bottom: 70,
    left: -30,
    width: 110,
    height: 110,
    borderRadius: 999,
    backgroundColor: splashColors.peach,
    opacity: 0.45,
  },
  iRosetteL: { position: "absolute", top: "12%", left: "4%", opacity: 0.8 },
  iRosetteR: { position: "absolute", top: "16%", right: "5%", opacity: 0.75 },
  iBookTL: { position: "absolute", top: "20%", left: "18%", opacity: 0.95 },
  iBookTR: { position: "absolute", top: "18%", right: "16%", opacity: 0.92 },
  iTablet: { position: "absolute", top: "28%", right: "8%", opacity: 0.95 },
  iPen: { position: "absolute", top: "36%", left: "7%", opacity: 0.92 },
  iChart: { position: "absolute", top: "40%", right: "20%", opacity: 0.9 },
  iSpark1: { position: "absolute", top: "46%", left: "28%", opacity: 0.95 },
  iSpark2: { position: "absolute", top: "50%", right: "28%", opacity: 0.9 },
  iSpark3: { position: "absolute", top: "56%", left: "48%", opacity: 0.85 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingBottom: 36,
  },
  brand: { alignItems: "center", maxWidth: 340 },
  logoLockup: { width: 280, height: 270 },
  loaderDock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: "9%",
    alignItems: "center",
  },
  loadingLabel: {
    marginTop: 10,
    fontSize: 14,
    letterSpacing: 0.2,
    color: splashColors.muted,
  },
});
