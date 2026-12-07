import { useTheme } from "./ThemeContext";

/** Page + header background: the design uses `--m-bg` for every role (light and dark). */
export function useSurfaceBg(): string {
  const { colors } = useTheme();
  return colors.bg;
}
