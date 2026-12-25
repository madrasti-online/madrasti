import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { useI18n, useRtlFlip, type Locale } from "../i18n";
import { useTheme, type ThemePref, THEME_KEY } from "../theme/ThemeContext";
import { Button, Eyebrow, Title } from "./ui";

const PREFS_KEY = "madrasti_preferences_v1";

type Prefs = {
  email: boolean;
  push: boolean;
  reduced: boolean;
};

const DEFAULTS: Prefs = { email: true, push: true, reduced: false };

export function PreferencesPanel({ hideAppearance = false }: { hideAppearance?: boolean } = {}) {
  const { t, locale, setLocale, isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const { preference, setPreference, colors } = useTheme();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [languageDraft, setLanguageDraft] = useState<Locale | null>(null);
  const [themeDraft, setThemeDraft] = useState<ThemePref | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [status, setStatus] = useState("");
  const language = languageDraft ?? locale;
  const theme = themeDraft ?? preference;

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(PREFS_KEY).then((raw) => {
      if (!active) return;
      try {
        const stored = JSON.parse(raw ?? "{}");
        // The canonical locale lives in i18n; ignore obsolete language mirrors on load.
        const next = { ...DEFAULTS };
        for (const key of ["email", "push", "reduced"] as const) {
          if (typeof stored?.[key] === "boolean") next[key] = stored[key];
        }
        setPrefs(next);
      } catch { /* malformed preferences: use defaults */ }
      setLoaded(true);
    }).catch(() => { if (active) setStatus("common.error"); });
    return () => { active = false; };
  }, []);

  const save = async () => {
    if (!loaded || saving.current) return;
    saving.current = true;
    setBusy(true);
    setStatus("");
    try {
      const entries: [string, string][] = [
        [PREFS_KEY, JSON.stringify({ ...prefs, language: language === "ar" ? "Arabic" : "English" })],
      ];
      if (theme !== preference) entries.push([THEME_KEY, theme]);
      const result = await setLocale(language, entries);
      if (result === "cancelled") {
        setLanguageDraft(null);
      } else if (result === "saved") {
        if (theme !== preference) setPreference(theme, { alreadySaved: true });
        setStatus("prefs.saved");
      } else {
        setStatus("common.error");
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const styles = makeStyles(colors);

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("more.preferences")}</Title>
      {status ? <Text accessibilityLiveRegion="polite" style={[styles.ok, status === "common.error" && { color: colors.rose }]}>{t(status)}</Text> : null}

      {hideAppearance ? null : (
        <>
          <Text style={[styles.label, { textAlign: isRtl ? "right" : "left" }]}>{t("more.appearance")}</Text>
          <View style={styles.segment}>
            {(["light", "dark", "system"] as ThemePref[]).map((k) => (
              <Pressable
                key={k}
                onPress={() => setThemeDraft(k)}
                style={[styles.segBtn, theme === k && styles.segOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: theme === k }}
              >
                <Text style={[styles.segText, theme === k && styles.segTextOn]}>
                  {t(`prefs.${k}`)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Text style={[styles.label, { textAlign: isRtl ? "right" : "left" }]}>{t("common.language")}</Text>
      <View style={styles.segment}>
        {(["en", "ar"] as const).map((lang) => (
          <Pressable
            key={lang}
            onPress={() => setLanguageDraft(lang)}
            accessibilityRole="button"
            accessibilityState={{ selected: language === lang }}
            style={[styles.segBtn, language === lang && styles.segOn]}
          >
            <Text style={[styles.segText, language === lang && styles.segTextOn]}>{lang === "ar" ? "العربية" : "English"}</Text>
          </Pressable>
        ))}
      </View>

      {(
        [
          ["email", "prefs.email"],
          ["push", "prefs.push"],
          ["reduced", "prefs.reduced"],
        ] as const
      ).map(([key, label]) => (
        <View key={key} style={[styles.prefRow, rtlFlip && styles.prefRowRtl]}>
          <Text style={[styles.prefLabel, { textAlign: isRtl ? "right" : "left" }]}>{t(label)}</Text>
          <Switch
            disabled={!loaded || busy}
            accessibilityLabel={t(label)}
            value={prefs[key]}
            onValueChange={(v) => setPrefs((p) => ({ ...p, [key]: v }))}
            trackColor={{ true: colors.brand, false: colors.line }}
            thumbColor={colors.panel}
          />
        </View>
      ))}

      <View style={{ marginTop: 16 }}>
        <Button label={t("prefs.save")} disabled={!loaded || busy} onPress={() => void save()} />
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    ok: { marginTop: 8, color: colors.good, fontWeight: "600" },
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
      minHeight: 44,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    segOn: { backgroundColor: colors.select },
    segText: { fontSize: 12, fontWeight: "700", color: colors.muted },
    segTextOn: { color: colors.onSelect },
    prefRowRtl: { flexDirection: "row-reverse" },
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
