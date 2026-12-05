import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, StatusBar, useColorScheme } from "react-native";

import { colors as lightColors } from "./colors";

export const THEME_KEY = "madrasti-theme";
export type ThemePref = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

/** Matches html[data-theme="dark"] remaps in design styles.css */
const darkColors = {
  ...lightColors,
  bg: "#1A2429",
  bgDeep: "#121A1E",
  panel: "#243036",
  ink: "#F4F1E8",
  muted: "#A3B4BA",
  line: "#3A474D",
  brand: "#4DB8C4",
  brandDeep: "#7BC9D0",
  brandSoft: "#1E3A40",
  solid: "#3A4A52",
  onSolid: "#F7F3EB",
  saffronSoft: "#3A3218",
  saffronInk: "#E8C86A",
  rose: "#E08A8A",
  roseSoft: "#3A1E1E",
  sky: "#8AA8E0",
  skySoft: "#1E2A3A",
  plum: "#C49AE0",
  plumSoft: "#2A1E33",
  good: "#6BC49A",
  goodSoft: "#163028",
  onHeroBg: "#FFFFFF",
  onHeroInk: "#0d6f7a",
} as const;

type ThemeColors = typeof lightColors;

type ThemeState = {
  preference: ThemePref;
  resolved: ResolvedTheme;
  colors: ThemeColors;
  setPreference: (pref: ThemePref) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePref>("system");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(THEME_KEY).then((raw) => {
      if (raw === "light" || raw === "dark" || raw === "system") setPreferenceState(raw);
      setReady(true);
    });
  }, []);

  const resolved: ResolvedTheme =
    preference === "system" ? (system === "dark" ? "dark" : "light") : preference;

  const setPreference = useCallback((pref: ThemePref) => {
    setPreferenceState(pref);
    void AsyncStorage.setItem(THEME_KEY, pref);
  }, []);

  useEffect(() => {
    if (!ready) return;
    StatusBar.setBarStyle(resolved === "dark" ? "light-content" : "dark-content");
  }, [ready, resolved]);

  const value = useMemo(
    () => ({
      preference,
      resolved,
      colors: (resolved === "dark" ? darkColors : lightColors) as ThemeColors,
      setPreference,
    }),
    [preference, resolved, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      preference: "system" as ThemePref,
      resolved: (Appearance.getColorScheme() === "dark" ? "dark" : "light") as ResolvedTheme,
      colors: lightColors,
      setPreference: (_pref: ThemePref) => undefined,
    };
  }
  return ctx;
}
