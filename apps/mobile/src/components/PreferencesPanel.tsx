import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { useI18n, type Locale } from "../i18n";
import { useTheme, type ThemePref, THEME_KEY } from "../theme/ThemeContext";
import { Button, Eyebrow, Title } from "./ui";

const PREFS_KEY = "madrasti_preferences_v1";

type Prefs = {
  language: "English" | "Arabic";
  email: boolean;
  push: boolean;
  reduced: boolean;
};

const DEFAULTS: Prefs = { language: "English", email: true, push: true, reduced: false };

export function PreferencesPanel() {
  const { t, locale, setLocale } = useI18n();
  const { preference, setPreference, colors } = useTheme();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [ok, setOk] = useState("");

  const load = useCallback(async () => {
    const prefsRaw = await AsyncStorage.getItem(PREFS_KEY);
    if (prefsRaw) {
      try {
        setPrefs({ ...DEFAULTS, ...JSON.parse(prefsRaw) });
      } catch {
        setPrefs({ ...DEFAULTS, language: locale === "ar" ? "Arabic" : "English" });
      }
    } else {
      setPrefs({ ...DEFAULTS, language: locale === "ar" ? "Arabic" : "English" });
    }
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    await AsyncStorage.setItem(THEME_KEY, preference);
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    if (prefs.reduced) {
      // Best-effort: OS reduce-motion cannot be forced; we store the preference for app animations.
      void AccessibilityInfo.isReduceMotionEnabled();
    }
    const nextLocale: Locale = prefs.language === "Arabic" ? "ar" : "en";
    if (nextLocale !== locale) setLocale(nextLocale);
    setOk("Preferences saved");
  };

  const styles = makeStyles(colors);

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("more.preferences")}</Title>
      {ok ? <Text style={styles.ok}>{ok}</Text> : null}

      <Text style={styles.label}>Appearance</Text>
      <View style={styles.segment}>
        {(["light", "dark", "system"] as ThemePref[]).map((k) => (
          <Pressable
            key={k}
            onPress={() => setPreference(k)}
            style={[styles.segBtn, preference === k && styles.segOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: preference === k }}
          >
            <Text style={[styles.segText, preference === k && styles.segTextOn]}>
              {k === "light" ? "Light" : k === "dark" ? "Dark" : "System"}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.hint}>
        {preference === "system"
          ? "System follows your device setting."
          : `Using ${preference} appearance.`}
      </Text>

      <Text style={styles.label}>Language</Text>
      <View style={styles.segment}>
        {(["English", "Arabic"] as const).map((lang) => (
          <Pressable
            key={lang}
            onPress={() => setPrefs((p) => ({ ...p, language: lang }))}
            style={[styles.segBtn, prefs.language === lang && styles.segOn]}
          >
            <Text style={[styles.segText, prefs.language === lang && styles.segTextOn]}>{lang}</Text>
          </Pressable>
        ))}
      </View>

      {(
        [
          ["email", "Email notifications"],
          ["push", "Push notifications"],
          ["reduced", "Reduce animations"],
        ] as const
      ).map(([key, label]) => (
        <View key={key} style={styles.prefRow}>
          <Text style={styles.prefLabel}>{label}</Text>
          <Switch
            value={prefs[key]}
            onValueChange={(v) => setPrefs((p) => ({ ...p, [key]: v }))}
            trackColor={{ true: colors.brand, false: colors.line }}
            thumbColor={colors.panel}
          />
        </View>
      ))}

      <View style={{ marginTop: 16 }}>
        <Button label="Save preferences" onPress={() => void save()} />
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    ok: { marginTop: 8, color: colors.good, fontWeight: "600" },
    hint: { marginTop: 8, color: colors.muted, fontSize: 12 },
    label: {
      marginTop: 16,
      marginBottom: 8,
      fontSize: 11,
      fontWeight: "700",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    segment: {
      flexDirection: "row",
      backgroundColor: colors.bgDeep,
      padding: 4,
      borderRadius: 14,
      gap: 4,
    },
    segBtn: {
      flex: 1,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    segOn: { backgroundColor: colors.select },
    segText: { fontSize: 12, fontWeight: "700", color: colors.muted },
    segTextOn: { color: colors.onSelect },
    prefRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 56,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    prefLabel: { fontSize: 14, fontWeight: "600", color: colors.ink },
  });
}
