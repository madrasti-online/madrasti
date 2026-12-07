/**
 * Student appearance styles — the zip's `.app-shell[data-student-style="playful"|"clean"]`
 * (madrasti.css "Student styles stay on the shell") and `setStudentStyle()`.
 * Every student screen reads the style through `useStudentStyle()` / `useStudentColors()`.
 */
import React, { createContext, useContext, useMemo } from "react";

import { studentStyles, studyNav, type DesignTokens } from "../../theme/designTokens";
import { useTheme } from "../../theme/ThemeContext";

export type StudentStyle = "playful" | "clean";

type Ctx = { style: StudentStyle; setStyle?: (s: StudentStyle) => void };

const StudentStyleCtx = createContext<Ctx>({ style: "clean" });

export function StudentStyleProvider({
  style = "clean",
  onChange,
  children,
}: {
  style?: StudentStyle;
  onChange?: (s: StudentStyle) => void;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ style, setStyle: onChange }), [style, onChange]);
  return <StudentStyleCtx.Provider value={value}>{children}</StudentStyleCtx.Provider>;
}

/** Current student style (default `clean`, like the zip's `let studentStyle='clean'`). */
export function useStudentStyle(): StudentStyle {
  return useContext(StudentStyleCtx).style;
}

/** `setStudentStyle()` handler of the surrounding provider (if the app wires one). */
export function useSetStudentStyle(): ((s: StudentStyle) => void) | undefined {
  return useContext(StudentStyleCtx).setStyle;
}

export type StudentPalette = DesignTokens & {
  /** `--m-hero` under the style: clean = brand-deep (dark: solid), playful = study nav. */
  hero: string;
  /** `--m-style-radius`: 16 clean, 24 playful (`.card`). */
  cardRadius: number;
  /** `.card` keeps `--m-shadow-sm` only in playful. */
  cardShadow: boolean;
  /** `--m-style-rule` (brand 5%) for the playful grid. */
  rule: string;
  style: StudentStyle;
  dark: boolean;
};

/** Design tokens with the student-style overrides applied (`--m-bg`, `--m-*-soft`, `--m-hero`). */
export function useStudentColors(): StudentPalette {
  const { colors, resolved } = useTheme();
  const style = useStudentStyle();
  return useMemo(() => {
    const dark = resolved === "dark";
    const over = studentStyles[style][dark ? "dark" : "light"];
    const hero = style === "playful" ? studyNav[resolved] : dark ? colors.solid : colors.brandDeep;
    return {
      ...colors,
      ...over,
      hero,
      cardRadius: style === "playful" ? 24 : 16,
      cardShadow: style === "playful",
      rule: `${colors.brand}0d`,
      style,
      dark,
    };
  }, [colors, resolved, style]);
}
