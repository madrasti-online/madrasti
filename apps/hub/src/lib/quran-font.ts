import { useEffect, useState } from "react";

export type QuranTextFontKey = "ibm" | "noto";

export const QURAN_TEXT_FONTS: { key: QuranTextFontKey; label: string; stack: string }[] = [
  {
    key: "ibm",
    label: "IBM Plex Sans Arabic",
    stack: '"IBM Plex Sans Arabic", "Noto Kufi Arabic", Tahoma, sans-serif',
  },
  {
    key: "noto",
    label: "Noto Kufi Arabic",
    stack: '"Noto Kufi Arabic", "IBM Plex Sans Arabic", Tahoma, sans-serif',
  },
];

const STORAGE_KEY = "madrasti.quranTextFont";
const CSS_VAR = "--q-quran-font";

function readStoredFont(): QuranTextFontKey {
  if (typeof window === "undefined") return "ibm";
  const v = window.localStorage.getItem(STORAGE_KEY);
  return v === "noto" ? "noto" : "ibm";
}

function applyFont(key: QuranTextFontKey) {
  if (typeof document === "undefined") return;
  const opt = QURAN_TEXT_FONTS.find((f) => f.key === key) ?? QURAN_TEXT_FONTS[0];
  document.documentElement.style.setProperty(CSS_VAR, opt.stack);
}

/** Apply the saved Quran text font to the whole page (call once on app load). */
export function applyStoredQuranFont() {
  applyFont(readStoredFont());
}

/** Shared Quran text font preference (persisted in localStorage). */
export function useQuranTextFont() {
  const [font, setFontState] = useState<QuranTextFontKey>("ibm");

  useEffect(() => {
    const stored = readStoredFont();
    setFontState(stored);
    applyFont(stored);
  }, []);

  const setFont = (key: QuranTextFontKey) => {
    setFontState(key);
    window.localStorage.setItem(STORAGE_KEY, key);
    applyFont(key);
  };

  return { font, setFont };
}
