import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Localization from "expo-localization";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { I18nManager, Platform } from "react-native";

import ar from "../../../../packages/i18n/locales/ar.json";
import en from "../../../../packages/i18n/locales/en.json";
import { setArabicUiFonts } from "../theme/fonts";
import { LanguageChangeDialog } from "./LanguageChangeDialog";

export type Locale = "en" | "ar";

const catalogs: Record<Locale, Record<string, string>> = {
  en: en as Record<string, string>,
  ar: ar as Record<string, string>,
};

const LANG_KEY = "madrasti_locale";

type StorageEntry = [string, string];
type ChangeResult = "saved" | "cancelled" | "failed";
type LocaleRequest = { next: Locale; entries: StorageEntry[]; done: (result: ChangeResult) => void };

type I18nState = {
  locale: Locale;
  t: (key: string) => string;
  /** Any staged preference writes are committed with the locale, only on confirmation. */
  setLocale: (next: Locale, entries?: StorageEntry[]) => Promise<ChangeResult>;
  /** Design preview only: switch language without the restart confirmation. */
  previewLocale: (next: Locale) => void;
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
  const [dialog, setDialog] = useState<Locale | null>(null);
  const pending = useRef<LocaleRequest | null>(null);
  const committing = useRef(false);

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

  const setLocale = useCallback<I18nState["setLocale"]>((next, entries = []) => {
    if (pending.current || committing.current) return Promise.resolve("cancelled");
    if (next === locale) {
      if (!entries.length) return Promise.resolve("saved");
      return AsyncStorage.multiSet(entries).then(() => "saved" as const, () => "failed" as const);
    }
    return new Promise<ChangeResult>((done) => {
      pending.current = { next, entries, done };
      setDialog(next);
    });
  }, [locale]);

  const answer = async (confirmed: boolean) => {
    const request = pending.current;
    if (!request) return;
    pending.current = null; // Ignore repeated taps, including Android Back during commit.
    setDialog(null);
    if (!confirmed) {
      request.done("cancelled");
      return;
    }
    committing.current = true;
    try {
      await AsyncStorage.multiSet([...request.entries, [LANG_KEY, request.next]]);
      const rtl = request.next === "ar";
      if (I18nManager.isRTL !== rtl) {
        I18nManager.allowRTL(rtl);
        I18nManager.forceRTL(rtl);
      }
      setLocaleState(request.next);
      request.done("saved");
      await reloadApp();
    } catch {
      request.done("failed");
    } finally {
      committing.current = false;
    }
  };

  const t = useCallback(
    (key: string) => catalogs[locale]?.[key] ?? catalogs.en[key] ?? key,
    [locale],
  );

  setArabicUiFonts(locale === "ar");

  useEffect(() => {
    const rtl = locale === "ar";
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.documentElement.lang = locale;
      // Keep the document direction LTR. Screens already mirror rows themselves;
      // dir=rtl would flip those manual reverses and pull Arabic back to the left.
      document.documentElement.dir = "ltr";
    }
    if (I18nManager.isRTL !== rtl) {
      I18nManager.allowRTL(rtl);
      I18nManager.forceRTL(rtl);
    }
  }, [locale]);

  const previewLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const value = useMemo(
    () => ({ locale, t, setLocale, previewLocale, isRtl: locale === "ar" }),
    [locale, t, setLocale, previewLocale],
  );

  return (
    <I18nContext.Provider value={value}>
      {children}
      {dialog && (
        <LanguageChangeDialog
          title={t("prefs.change_language")}
          message={t(dialog === "ar" ? "prefs.restart_ar" : "prefs.restart_en")}
          cancel={t("common.cancel")}
          confirm={t("prefs.change_restart")}
          onCancel={() => void answer(false)}
          onConfirm={() => void answer(true)}
        />
      )}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}

/** Web often keeps I18nManager LTR after Arabic is selected, so rows still need a manual flip. */
export function useRtlFlip() {
  const { isRtl } = useI18n();
  return isRtl && !I18nManager.isRTL;
}
