import React from "react";
import { StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";

import { useKidsTheme } from "../../theme/KidsThemeContext";
import { LinearGradient } from "../LinearGradient";

/** Soft age-tinted wash + light doodles (student only). */
export function KidsBackdrop({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { enabled, theme } = useKidsTheme();
  const { width } = useWindowDimensions();
  const tablet = width >= 700;

  if (!enabled) {
    return <View style={[{ flex: 1 }, style]}>{children}</View>;
  }

  return (
    <View style={[{ flex: 1, backgroundColor: theme.bg1 }, style]}>
      <LinearGradient
        colors={[theme.bg0, theme.bg1, theme.bg2, theme.bg3]}
        style={StyleSheet.absoluteFill}
      />
      {theme.playful ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox={tablet ? "0 0 720 560" : "0 0 360 740"}>
            <Ellipse cx="40" cy="120" rx="28" ry="18" fill={theme.navOn} opacity={0.45} />
            <Ellipse cx={tablet ? "680" : "320"} cy="80" rx="36" ry="22" fill={theme.navOn} opacity={0.35} />
            <Circle cx={tablet ? "90" : "70"} cy={tablet ? "480" : "620"} r="10" fill={theme.hero2} opacity={0.25} />
            <Circle cx={tablet ? "640" : "300"} cy={tablet ? "420" : "540"} r="8" fill={theme.cta} opacity={0.3} />
            <Path
              d={tablet ? "M600 500c20-30 50-20 40 10" : "M280 660c16-24 40-16 32 8"}
              stroke={theme.hero1}
              strokeWidth={2}
              fill="none"
              opacity={0.2}
            />
          </Svg>
        </View>
      ) : null}
      {children}
    </View>
  );
}
