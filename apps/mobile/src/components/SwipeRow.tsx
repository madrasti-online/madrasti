/**
 * Swipe row — exact port of the zip's `swipeItem()` markup + `initSwipes()` behaviour:
 *   .swipe-row      overflow hidden, radius 20, --m-bg-deep (margin 8 0 — give the list `gap: 8`)
 *   .swipe-actions  inset 2, radius 18, left action (default --m-good) / right action (--m-rose), 96px wide,
 *                   12px/700 --m-on-brand label, padding 0 14
 *   .swipe-card     --m-panel, 1px --m-line (no bottom border: `.list-item:last-child`), radius 20, padding 12 14,
 *                   row/gap 12 like `.list-item`; follows the finger (clamped to ±105px),
 *                   snaps back with `transform .2s ease`; a drag past 62px commits.
 * Physical directions (as in the zip): dragging right reveals the left action and calls `onSwipeRight`.
 *
 * `mode="dismiss"` (zip `data-kind="generic"`): right → card snaps back, row dims to .45 for 220ms, then
 * `onSwipeRight`; left → card slides to -110% and `onSwipeLeft` fires after 180ms (remove the item then).
 * `mode="reset"` (attendance / review / published kinds): the card snaps back and the handler fires at once.
 */
import React, { useCallback, useRef } from "react";
import { I18nManager, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { useTheme } from "../theme/ThemeContext";

export type SwipeActionTone = "good" | "blue" | "amber" | "rose";

const MAX = 105;
const COMMIT = 62;
const SNAP = { duration: 200, easing: Easing.bezier(0.25, 0.1, 0.25, 1) };

export function SwipeRow({
  children,
  leftLabel = "Done",
  rightLabel = "Delete",
  leftTone = "good",
  rightTone = "rose",
  mode = "dismiss",
  onSwipeRight,
  onSwipeLeft,
  style,
  cardStyle,
}: {
  /** Card content, laid out as `.list-item` (row, gap 12, centred). */
  children: React.ReactNode;
  leftLabel?: string;
  rightLabel?: string;
  leftTone?: SwipeActionTone;
  rightTone?: SwipeActionTone;
  mode?: "dismiss" | "reset";
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  style?: ViewStyle;
  cardStyle?: ViewStyle;
}) {
  const { colors } = useTheme();
  const tx = useSharedValue(0);
  const width = useRef(0);
  const dim = useSharedValue(1);

  const toneBg = (t: SwipeActionTone) =>
    t === "blue" ? colors.sky : t === "amber" ? colors.saffronInk : t === "rose" ? colors.rose : colors.good;

  const commit = useCallback(
    (dir: "left" | "right") => {
      if (mode === "reset") {
        tx.value = withTiming(0, SNAP);
        (dir === "right" ? onSwipeRight : onSwipeLeft)?.();
        return;
      }
      if (dir === "right") {
        tx.value = withTiming(0, SNAP);
        dim.value = 0.45;
        setTimeout(() => {
          dim.value = 1;
          onSwipeRight?.();
        }, 220);
      } else {
        tx.value = withTiming(-1.1 * (width.current || 400), SNAP);
        setTimeout(() => onSwipeLeft?.(), 180);
      }
    },
    [mode, onSwipeLeft, onSwipeRight, tx, dim],
  );

  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      tx.value = Math.max(-MAX, Math.min(MAX, e.translationX));
    })
    .onEnd(() => {
      const dx = tx.value;
      if (Math.abs(dx) > COMMIT) commit(dx > 0 ? "right" : "left");
      else tx.value = withTiming(0, SNAP);
    })
    .onFinalize((_e, success) => {
      if (!success) tx.value = withTiming(0, SNAP);
    });

  const cardAnim = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  const rowAnim = useAnimatedStyle(() => ({ opacity: dim.value }));

  return (
    <Animated.View
      style={[styles.row, { backgroundColor: colors.bgDeep }, rowAnim, style]}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
      }}
    >
      <View style={[styles.actions, I18nManager.isRTL && { flexDirection: "row-reverse" }]} pointerEvents="none">
        <View style={[styles.action, styles.actionLeft, { backgroundColor: toneBg(leftTone) }]}>
          <Text style={[styles.actionText, { color: colors.onBrand }]}>{leftLabel}</Text>
        </View>
        <View style={[styles.action, styles.actionRight, { backgroundColor: toneBg(rightTone) }]}>
          <Text style={[styles.actionText, { color: colors.onBrand }]}>{rightLabel}</Text>
        </View>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.line }, cardAnim, cardStyle]}>
          {children}
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { position: "relative", overflow: "hidden", borderRadius: 20 },
  actions: {
    position: "absolute",
    top: 2,
    bottom: 2,
    left: 2,
    right: 2,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "stretch",
  },
  action: { width: 96, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14 },
  actionLeft: { justifyContent: "flex-start" },
  actionRight: { justifyContent: "flex-end" },
  actionText: { fontSize: 12, fontWeight: "700" },
  card: {
    zIndex: 2,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
