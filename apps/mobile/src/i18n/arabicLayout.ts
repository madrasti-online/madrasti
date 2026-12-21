import { I18nManager, Platform, type TextStyle, type ViewStyle } from "react-native";

/**
 * Quran and Arabic lessons always read from the right, whether the app
 * language is English or Arabic. Do not key this off the UI direction:
 * a right-to-left app plus a manual reverse lays the words out left-to-right.
 */
export const rtlRow: ViewStyle = { direction: "rtl", flexDirection: "row" };

/** Keep Arabic aligned to the physical right. Android mirrors left/right when the app is RTL. */
export function arabicAlign(): TextStyle {
  const swap =
    Platform.OS === "android" && I18nManager.isRTL && I18nManager.doLeftAndRightSwapInRTL;
  return { writingDirection: "rtl", textAlign: swap ? "left" : "right" };
}
