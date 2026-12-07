/**
 * Toast — exact port of the zip's `showToast()` + `.toast` CSS:
 *   bottom 100, centred, max-width 88%, --m-solid bg, --m-on-solid 12px/600 text, padding 12 16, radius 16,
 *   --m-shadow-lg; `:before` = 18px saffron circle with an ink "✓" (11px), margin-right 8.
 *   Hidden: opacity 0, translateY(20) scale(.96); shown for 1800ms; transition .25s cubic-bezier(.2,.9,.2,1).
 * Mount `<ToastProvider>` once near the root and call `useToast()(message)` anywhere below it.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { shadows } from "../theme/designTokens";
import { useTheme } from "../theme/ThemeContext";

const EASE = Easing.bezier(0.2, 0.9, 0.2, 1);
const DURATION = 1800;

/** Presentational toast; animates in/out with `visible`. Position it with `style` (defaults to the zip's bottom 100). */
export function Toast({ message, visible, style }: { message: string; visible: boolean; style?: ViewStyle }) {
  const { colors, resolved } = useTheme();
  const t = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    t.value = withTiming(visible ? 1 : 0, { duration: 250, easing: EASE });
  }, [visible, t]);

  const anim = useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: 20 * (1 - t.value) }, { scale: 0.96 + 0.04 * t.value }],
  }));

  return (
    <View pointerEvents="none" style={[styles.dock, style]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          { backgroundColor: colors.solid, shadowColor: resolved === "dark" ? "#000" : "#003540" },
          anim,
        ]}
      >
        <View style={styles.row}>
          <View style={[styles.check, { backgroundColor: colors.saffron }]}>
            <Text style={[styles.checkMark, { color: colors.ink }]}>✓</Text>
          </View>
          <Text style={[styles.text, { color: colors.onSolid }]}>{message}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

type ShowToast = (message: string) => void;
const ToastContext = createContext<ShowToast | null>(null);

/** Hosts one toast for the subtree (absolute, bottom 100). `showToast(msg)` replaces the current message. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({ message: "", visible: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ShowToast>((message) => {
    if (timer.current) clearTimeout(timer.current);
    setState({ message, visible: true });
    timer.current = setTimeout(() => setState((s) => ({ ...s, visible: false })), DURATION);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      <View style={{ flex: 1 }}>
        {children}
        <Toast message={state.message} visible={state.visible} />
      </View>
    </ToastContext.Provider>
  );
}

/** Returns `showToast(message)`. Outside a provider it is a no-op (and warns in dev). */
export function useToast(): ShowToast {
  const ctx = useContext(ToastContext);
  return (
    ctx ??
    ((message: string) => {
      if (__DEV__) console.warn(`[Toast] no <ToastProvider>: ${message}`);
    })
  );
}

const styles = StyleSheet.create({
  dock: {
    position: Platform.OS === "web" ? ("fixed" as "absolute") : "absolute",
    left: 0,
    right: 0,
    bottom: 100,
    alignItems: "center",
    zIndex: 40,
    elevation: 40,
  },
  toast: {
    maxWidth: "88%",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    shadowOpacity: 0.35,
    shadowRadius: shadows.lg.radius / 2,
    shadowOffset: { width: 0, height: shadows.lg.offsetY },
    elevation: shadows.lg.elevation,
  },
  row: { flexDirection: "row", alignItems: "center" },
  text: { fontSize: 12, fontWeight: "600", textAlign: "center", lineHeight: 18, flexShrink: 1 },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    marginEnd: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  checkMark: { fontSize: 11, lineHeight: 14 },
});
