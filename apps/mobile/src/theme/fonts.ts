import React from "react";
import { I18nManager, StyleSheet, Text } from "react-native";

/**
 * Design typography: body = Plus Jakarta Sans, display = Bricolage Grotesque,
 * Arabic (`dir="rtl"`) = IBM Plex Sans Arabic for everything, headings included.
 * React Native has no CSS `font-weight` for custom families, so the family is picked per weight.
 */
const JAKARTA: Record<string, string> = {
  "400": "PlusJakartaSans_400Regular",
  "600": "PlusJakartaSans_600SemiBold",
  "700": "PlusJakartaSans_700Bold",
  "800": "PlusJakartaSans_800ExtraBold",
};
const PLEX: Record<string, string> = {
  "400": "IBMPlexSansArabic_400Regular",
  "600": "IBMPlexSansArabic_600SemiBold",
  "700": "IBMPlexSansArabic_700Bold",
  "800": "IBMPlexSansArabic_700Bold",
};

function bucket(weight: unknown): string {
  const w = weight === "bold" ? 700 : weight === "normal" || weight == null ? 400 : Number(weight);
  if (!Number.isFinite(w)) return "400";
  if (w >= 800) return "800";
  if (w >= 700) return "700";
  if (w >= 600) return "600";
  return "400";
}

let installed = false;

/** Make every <Text> use the design fonts unless it sets its own non-brand family. */
export function installGlobalFonts(): void {
  if (installed) return;
  installed = true;
  const anyText = Text as unknown as {
    render?: (props: { style?: unknown }, ref: unknown) => React.ReactElement<{ style?: unknown }>;
  };
  const original = anyText.render;
  if (typeof original !== "function") return;
  anyText.render = function patched(this: unknown, props, ref) {
    const el = original.call(this, props, ref);
    try {
      const flat = (StyleSheet.flatten(el.props.style as never) || {}) as {
        fontFamily?: string;
        fontWeight?: string | number;
      };
      const rtl = I18nManager.isRTL;
      const fam = flat.fontFamily;
      // Keep any explicit non-brand family (monospace, Quran mushaf fonts, icons ...).
      if (fam && !fam.startsWith("Bricolage") && !fam.startsWith("PlusJakarta") && !fam.startsWith("IBMPlex")) return el;
      let family: string;
      if (rtl) family = PLEX[bucket(flat.fontWeight ?? (fam?.startsWith("Bricolage") ? 700 : 400))];
      else if (fam?.startsWith("Bricolage")) return el;
      else family = JAKARTA[bucket(flat.fontWeight)];
      return React.cloneElement(el, { style: [el.props.style, { fontFamily: family, fontWeight: "normal" }] });
    } catch {
      return el;
    }
  };
}
