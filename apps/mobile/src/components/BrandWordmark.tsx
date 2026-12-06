import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "../theme/ThemeContext";

/** Two-line app name: مدرستي on top, Madrasti below. */
export function BrandWordmark({
  light = false,
  compact = false,
  align = "left",
  style,
}: {
  light?: boolean;
  compact?: boolean;
  align?: "left" | "center";
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const top = light ? "rgba(255,255,255,0.95)" : colors.brand;
  const bottom = light ? "#FFFFFF" : colors.ink;
  const textAlign = align;
  return (
    <View
      style={[styles.wrap, align === "center" && styles.wrapCenter, style]}
      accessibilityRole="header"
      accessibilityLabel="مدرستي Madrasti"
    >
      <Text style={[styles.ar, compact && styles.arCompact, !compact && styles.arLarge, { color: top, textAlign }]}>
        مدرستي
      </Text>
      <Text style={[styles.en, compact && styles.enCompact, !compact && styles.enLarge, { color: bottom, textAlign }]}>
        Madrasti
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { justifyContent: "center", minWidth: 0 },
  wrapCenter: { alignItems: "center" },
  ar: {
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 18,
    letterSpacing: 0.2,
    writingDirection: "rtl",
  },
  arCompact: { fontSize: 13, lineHeight: 16 },
  arLarge: { fontSize: 28, lineHeight: 34 },
  en: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: -0.2,
    marginTop: 1,
  },
  enCompact: { fontSize: 11, lineHeight: 13 },
  enLarge: { fontSize: 16, lineHeight: 20, marginTop: 2 },
});
