import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GuestIcon } from "../guest/GuestIcon";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

const LOGO = require("../../assets/madrasti-logo.png");
const LOGO_WHITE = require("../../assets/madrasti-logo-white.png");
const LOGO_H = 34;
const LOGO_W = Math.round((LOGO_H * 1024) / 517);

/** Logo sits on the reading-start corner: left in English, right in Arabic. */
export function BrandCornerBar({
  tone = "light",
  safeTop = false,
}: {
  tone?: "light" | "dark";
  safeTop?: boolean;
}) {
  const { t, locale, setLocale, isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const next = locale === "ar" ? "en" : "ar";
  const dark = tone === "dark";

  return (
    <View style={[styles.bar, safeTop && { paddingTop: insets.top }, dark ? styles.barDark : styles.barLight]}>
      <View style={styles.row}>
        <Image
          source={dark ? LOGO_WHITE : LOGO}
          style={[styles.logo, isRtl ? styles.pinRight : styles.pinLeft]}
          contentFit="contain"
          accessibilityLabel="Madrasti"
        />
        <Pressable
          onPress={() => void setLocale(next)}
          style={[styles.lang, dark && styles.langDark, isRtl ? styles.pinLeftLang : styles.pinRightLang]}
          accessibilityRole="button"
          accessibilityLabel={t("guest.change_language")}
        >
          <GuestIcon name="lang" size={14} color={dark ? "#fff" : lightTokens.brand} />
          <Text style={[styles.langText, dark && styles.langTextDark]}>{locale === "ar" ? "EN" : "العربية"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingBottom: 4 },
  barLight: { backgroundColor: "transparent" },
  barDark: { backgroundColor: "transparent" },
  row: { height: 52, justifyContent: "center" },
  logo: {
    position: "absolute",
    top: 9,
    height: LOGO_H,
    width: LOGO_W,
  },
  pinLeft: { left: 16 },
  pinRight: { right: 16 },
  lang: {
    position: "absolute",
    top: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langDark: {
    borderColor: "rgba(255,255,255,0.4)",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  pinLeftLang: { left: 16 },
  pinRightLang: { right: 16 },
  langText: { color: lightTokens.brand, fontSize: 12, fontWeight: "700" },
  langTextDark: { color: "#fff" },
});
