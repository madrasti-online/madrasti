import React from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { useTabletLayout } from "./useTabletLayout";

/** Side-by-side panes on tablet; stacks on phone. */
export function TabletSplit({
  left,
  right,
  style,
  leftStyle,
  rightStyle,
  /** left : right flex ratio on tablet (default 1.1 : 0.9) */
  ratio = [1.1, 0.9],
}: {
  left: React.ReactNode;
  right: React.ReactNode;
  style?: ViewStyle;
  leftStyle?: ViewStyle;
  rightStyle?: ViewStyle;
  ratio?: [number, number];
}) {
  const { isTablet, gap } = useTabletLayout();
  if (!isTablet) {
    return (
      <View style={style}>
        {left}
        {right}
      </View>
    );
  }
  return (
    <View style={[styles.row, { gap }, style]}>
      <View style={[{ flex: ratio[0], minWidth: 0 }, leftStyle]}>{left}</View>
      <View style={[{ flex: ratio[1], minWidth: 0 }, rightStyle]}>{right}</View>
    </View>
  );
}

/** Wrap children in a 2-column grid on tablet. */
export function TabletGrid({
  children,
  style,
  minChildWidth = 280,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  minChildWidth?: number;
}) {
  const { isTablet, gap } = useTabletLayout();
  const items = React.Children.toArray(children).filter(Boolean);
  if (!isTablet || items.length < 2) {
    return <View style={style}>{children}</View>;
  }
  return (
    <View style={[styles.grid, { gap }, style]}>
      {items.map((child, i) => (
        <View key={i} style={[styles.gridCell, { minWidth: minChildWidth }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  gridCell: { flexGrow: 1, flexBasis: "46%", maxWidth: "100%" },
});
