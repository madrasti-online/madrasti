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

/** UI copy follows the app language. Arabic stays on the physical right, including after Android swaps left and right. */
export function uiTextAlign(isRtl: boolean): TextStyle {
  return isRtl ? arabicAlign() : { textAlign: "left" };
}

/** Place a heading on the reading-start edge. Native RTL already treats flex-start as the right. */
export function uiAlignSelf(isRtl: boolean): ViewStyle {
  if (!isRtl) return { alignSelf: "flex-start" };
  return { alignSelf: I18nManager.isRTL ? "flex-start" : "flex-end" };
}
