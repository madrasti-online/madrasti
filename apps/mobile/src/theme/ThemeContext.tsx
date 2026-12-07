import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, StatusBar, useColorScheme } from "react-native";

import { colors as lightColors, dark as darkColors } from "./colors";
import type { DesignTokens } from "./designTokens";

export const THEME_KEY = "madrasti-theme";
export type ThemePref = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

type ThemeColors = DesignTokens;

type ThemeState = {
  preference: ThemePref;
  resolved: ResolvedTheme;
  colors: ThemeColors;
  setPreference: (pref: ThemePref, options?: { alreadySaved: boolean }) => void;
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

  const setPreference = useCallback<ThemeState["setPreference"]>((pref, options) => {
    setPreferenceState(pref);
    if (!options?.alreadySaved) void AsyncStorage.setItem(THEME_KEY, pref);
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
