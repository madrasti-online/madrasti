import { useWindowDimensions } from "react-native";

/** Phone < 700, tablet/iPad-style ≥ 700 (matches kids preview). */
export const TABLET_MIN_WIDTH = 700;

export function useTabletLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = width >= TABLET_MIN_WIDTH;
  const isLandscape = width > height;
  return {
    width,
    height,
    isTablet,
    isLandscape,
    /** Horizontal page padding */
    pagePad: isTablet ? 28 : 16,
    /** Gap between split panes / card grids */
    gap: isTablet ? 16 : 10,
    /** Max content width on large tablets */
    contentMax: isTablet ? Math.min(width - 48, 980) : width,
  };
}
