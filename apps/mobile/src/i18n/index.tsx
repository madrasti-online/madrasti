import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Localization from "expo-localization";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Alert, I18nManager } from "react-native";

import ar from "../../../../packages/i18n/locales/ar.json";
import en from "../../../../packages/i18n/locales/en.json";

export type Locale = "en" | "ar";

const catalogs: Record<Locale, Record<string, string>> = {
  en: en as Record<string, string>,
  ar: ar as Record<string, string>,
};

const LANG_KEY = "madrasti_locale";

type I18nState = {
  locale: Locale;
  t: (key: string) => string;
  setLocale: (locale: Locale) => void;
  isRtl: boolean;
};

const I18nContext = createContext<I18nState | null>(null);

async function reloadApp() {
  try {
    const Updates = await import("expo-updates");
    await Updates.reloadAsync();
    return;
  } catch {
    /* fall through */
  }
  try {
    // Expo SDK helper when available
    const expo = await import("expo");
    if (typeof (expo as { reloadAppAsync?: () => Promise<void> }).reloadAppAsync === "function") {
      await (expo as { reloadAppAsync: () => Promise<void> }).reloadAppAsync();
      return;
    }
  } catch {
    /* fall through */
  }
  // Dev / last resort
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DevSettings } = require("react-native") as { DevSettings?: { reload?: () => void } };
  DevSettings?.reload?.();
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    (async () => {
      const saved = (await AsyncStorage.getItem(LANG_KEY)) as Locale | null;
      if (saved === "en" || saved === "ar") {
        setLocaleState(saved);
        return;
      }
      const device = Localization.getLocales()?.[0]?.languageCode;
      if (device === "ar") setLocaleState("ar");
    })();
  }, []);

  const setLocale = useCallback((next: Locale) => {
    const rtl = next === "ar";
    const needsRtlFlip = I18nManager.isRTL !== rtl;
    setLocaleState(next);
    void (async () => {
      await AsyncStorage.setItem(LANG_KEY, next);
      if (needsRtlFlip) {
        I18nManager.allowRTL(rtl);
        I18nManager.forceRTL(rtl);
      }
      // Always reload so nav icons/labels and layout settle correctly
      Alert.alert(
        next === "ar" ? "اللغة" : "Language",
        catalogs[next]["common.restarting"] || "Restarting…",
        [
          {
            text: "OK",
            onPress: () => {
              void reloadApp();
            },
          },
        ],
      );
    })();
  }, []);

  const t = useCallback(
    (key: string) => catalogs[locale]?.[key] ?? catalogs.en[key] ?? key,
    [locale],
  );

  const value = useMemo(
    () => ({ locale, t, setLocale, isRtl: locale === "ar" }),
    [locale, t, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
