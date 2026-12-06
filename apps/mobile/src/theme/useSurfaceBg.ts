import { useAuth } from "../auth/AuthContext";
import { surfaceFor } from "./colors";
import { useKidsTheme } from "./KidsThemeContext";
import { useTheme } from "./ThemeContext";

/**
 * Page + header wash that matches the role / kids hero banner family
 * (avoids cream header sitting on a teal/plum/blue hero).
 */
export function useSurfaceBg(): string {
  const { role, teacherKind } = useAuth();
  const { colors, resolved } = useTheme();
  const kids = useKidsTheme();

  if (kids.enabled) return kids.theme.bg1;

  if (resolved === "dark") return colors.bg;

  const privateTutor = role === "teacher" && teacherKind === "private";
  return surfaceFor(role, privateTutor);
}
