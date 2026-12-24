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
/** Arabic UI fonts. Web preview often keeps I18nManager.isRTL false after a language switch. */
let arabicUi = false;

export function setArabicUiFonts(on: boolean) {
  arabicUi = on;
}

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
    try {
      const flat = (StyleSheet.flatten(props?.style as never) || {}) as {
        fontFamily?: string;
        fontWeight?: string | number;
        textAlign?: string;
        writingDirection?: string;
      };
      const rtl = I18nManager.isRTL || arabicUi;
      const fam = flat.fontFamily;
      // Keep any explicit non-brand family (monospace, Quran mushaf fonts, icons ...).
      if (fam && !fam.startsWith("Bricolage") && !fam.startsWith("PlusJakarta") && !fam.startsWith("IBMPlex")) {
        return original.call(this, props, ref);
      }
      if (!rtl && fam?.startsWith("Bricolage")) return original.call(this, props, ref);
      const family = rtl
        ? PLEX[bucket(flat.fontWeight ?? (fam?.startsWith("Bricolage") ? 700 : 400))]
        : JAKARTA[bucket(flat.fontWeight)];
      // Set the family on the props before render. On web, styling the element
      // afterwards never becomes a CSS class, so the body font stays the system font.
      // One object (not an array): an array style on a nested web <span> throws.
      // Arabic copy starts on the right unless the screen already chose an alignment
      // (centred button labels and the footer keep textAlign: "center").
      const align =
        rtl && !flat.textAlign
          ? { textAlign: "right" as const, writingDirection: (flat.writingDirection || "rtl") as "rtl" }
          : null;
      const next = {
        ...props,
        style: { ...flat, ...(align || {}), fontFamily: family, fontWeight: "normal" as const },
      };
      return original.call(this, next, ref);
    } catch {
      return original.call(this, props, ref);
    }
  };
}
