import { darkTokens, heroStops, lightTokens, roleAccent, type DesignTokens } from "./designTokens";

/**
 * Design tokens from madrati-learning-hub (the design zip is the source of truth).
 * Values are generated from its styles.css — see designTokens.ts.
 */
export const colors: DesignTokens = lightTokens;
export const dark: DesignTokens = darkTokens;

export type AppRole = "parent" | "teacher" | "student" | "staff";
export type HeroRole = "parent" | "teacher" | "student" | "tutor";

export function heroRole(role: AppRole, privateTutor = false): HeroRole {
  if (role === "staff") return "teacher";
  return privateTutor ? "tutor" : role;
}

/** Gradient stops of the role hero (radial glow over a 140deg linear gradient). */
export function heroGradient(role: AppRole, privateTutor = false, resolved: "light" | "dark" = "light") {
  const r = heroRole(role, privateTutor);
  if (resolved === "dark" && r === "parent") return heroStops.parentDark;
  return heroStops[r];
}

/** First/last colour of the hero gradient (used where a flat colour is needed, e.g. the role dot). */
export function heroColors(role: AppRole, privateTutor = false): [string, string] {
  const g = heroGradient(role, privateTutor);
  return [g.from, g.to];
}

/** Page background: the design uses --m-bg for every role. */
export function surfaceFor(_role: AppRole, _privateTutor = false): string {
  return colors.bg;
}

/** Role accent (--m-accent): saffron for parent/student, sky for teacher, plum for tutor. */
export function accentFor(role: AppRole, privateTutor = false, palette: DesignTokens = colors): string {
  const key = roleAccent[heroRole(role, privateTutor)];
  return palette[key];
}
