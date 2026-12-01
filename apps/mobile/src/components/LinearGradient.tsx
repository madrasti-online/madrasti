import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

/** Lightweight gradient stand-in (solid primary) so we don't require native gradient at scaffold time. */
export function LinearGradient({
  colors,
  style,
  children,
}: {
  colors: string[];
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  return (
    <View style={[styles.base, { backgroundColor: colors[0] || "#1A5560" }, style]}>
      <View
        pointerEvents="none"
        style={[styles.wash, { backgroundColor: colors[1] || colors[0], opacity: 0.55 }]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: "hidden" },
  wash: {
    ...StyleSheet.absoluteFill,
    left: "35%",
    borderTopLeftRadius: 80,
    borderBottomLeftRadius: 120,
  },
});
