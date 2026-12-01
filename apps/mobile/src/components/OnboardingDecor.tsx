import React from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { splashColors } from "./BootSplash";

/** Soft corner blobs + faint geometric accents matching the onboarding mockups. */
export function OnboardingDecor() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={210} height={180} style={styles.topLeft} viewBox="0 0 300 260">
        <Path d="M0 0 L280 0 C250 70, 175 75, 135 125 C95 175, 80 230, 0 245 Z" fill="#BCE0E2" />
        <Path
          d="M292 0 C262 82, 185 88, 145 138 C105 188, 88 242, 0 256"
          stroke={splashColors.gold}
          strokeWidth={2}
          fill="none"
        />
      </Svg>

      <View style={styles.topRightPeach} />
      <View style={styles.topRightGold} />

      <Svg width={120} height={120} style={styles.rosetteTL} viewBox="0 0 140 140">
        <Circle cx="70" cy="70" r="54" stroke={splashColors.gold} strokeWidth={1.2} strokeOpacity={0.45} fill="none" />
        <Circle cx="70" cy="70" r="38" stroke={splashColors.gold} strokeWidth={1.2} strokeOpacity={0.45} fill="none" />
        <Rect
          x="32"
          y="32"
          width="76"
          height="76"
          stroke={splashColors.gold}
          strokeWidth={1.1}
          strokeOpacity={0.4}
          fill="none"
        />
      </Svg>

      <Svg width={90} height={90} style={styles.rosetteTR} viewBox="0 0 140 140">
        <Circle cx="70" cy="70" r="48" stroke="#A8D5D8" strokeWidth={1.2} strokeOpacity={0.55} fill="none" />
        <Circle cx="70" cy="70" r="32" stroke="#A8D5D8" strokeWidth={1.1} strokeOpacity={0.45} fill="none" />
      </Svg>

      <Svg width={70} height={70} style={styles.sparkleMid} viewBox="0 0 100 100">
        <Path d="M30 12 L34 26 L48 30 L34 34 L30 48 L26 34 L12 30 L26 26 Z" fill={splashColors.gold} />
        <Path d="M74 52 L76.5 61.5 L86 64 L76.5 66.5 L74 76 L71.5 66.5 L62 64 L71.5 61.5 Z" fill="#A8D5D8" />
        <Circle cx="65" cy="24" r="3.5" fill="#F2C4AE" />
      </Svg>

      <View style={styles.bottomLeftTeal} />
      <View style={styles.bottomLeftPeach} />

      <Svg width={240} height={190} style={styles.bottomRight} viewBox="0 0 320 260">
        <Path
          d="M320 260 L40 260 C75 190, 155 195, 195 140 C235 85, 255 30, 320 15 Z"
          fill={splashColors.gold}
          fillOpacity={0.75}
        />
        <Path d="M160 260 C175 215, 225 210, 260 175 C285 150, 300 110, 320 95" fill="#F2C4AE" fillOpacity={0.8} />
      </Svg>

      <Svg width={100} height={100} style={styles.rosetteBR} viewBox="0 0 140 140">
        <Circle cx="70" cy="70" r="50" stroke={splashColors.gold} strokeWidth={1.1} strokeOpacity={0.4} fill="none" />
        <Circle cx="70" cy="70" r="34" stroke={splashColors.gold} strokeWidth={1.1} strokeOpacity={0.35} fill="none" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  topLeft: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  topRightPeach: {
    position: "absolute",
    top: -30,
    right: -20,
    width: 140,
    height: 140,
    borderRadius: 999,
    backgroundColor: "#F2C4AE",
    opacity: 0.55,
  },
  topRightGold: {
    position: "absolute",
    top: 40,
    right: -50,
    width: 160,
    height: 160,
    borderRadius: 999,
    backgroundColor: splashColors.gold,
    opacity: 0.35,
  },
  rosetteTL: {
    position: "absolute",
    top: 96,
    left: 18,
    opacity: 0.7,
  },
  rosetteTR: {
    position: "absolute",
    top: 120,
    right: 24,
    opacity: 0.65,
  },
  sparkleMid: {
    position: "absolute",
    top: "38%",
    right: 28,
  },
  bottomLeftTeal: {
    position: "absolute",
    bottom: -40,
    left: -50,
    width: 180,
    height: 180,
    borderRadius: 999,
    backgroundColor: "#BCE0E2",
    opacity: 0.55,
  },
  bottomLeftPeach: {
    position: "absolute",
    bottom: 20,
    left: -30,
    width: 120,
    height: 120,
    borderRadius: 999,
    backgroundColor: "#F2C4AE",
    opacity: 0.45,
  },
  bottomRight: {
    position: "absolute",
    right: 0,
    bottom: 0,
  },
  rosetteBR: {
    position: "absolute",
    right: 18,
    bottom: 120,
    opacity: 0.55,
  },
});
