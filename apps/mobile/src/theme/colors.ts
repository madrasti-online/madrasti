/** Design tokens: Madrasti teal + white (match web / launcher icon). */
export const colors = {
  bg: "#F4FBFC",
  bgDeep: "#E5F4F6",
  panel: "#FFFFFF",
  ink: "#1A353F",
  muted: "#6B818A",
  line: "#D7EBEE",
  brand: "#11818F",
  brandDeep: "#0d6f7a",
  brandSoft: "#E8F4F6",
  onBrand: "#FFFFFF",
  saffron: "#E5B445",
  saffronSoft: "#F8EED6",
  saffronInk: "#9A6B1C",
  rose: "#C45A5A",
  roseSoft: "#F7E8E8",
  sky: "#4A78C2",
  skySoft: "#E8EFF8",
  plum: "#8B5BA8",
  plumSoft: "#F3EAF7",
  good: "#2F9B6A",
  goodSoft: "#E4F5EC",
} as const;

export type AppRole = "parent" | "teacher" | "student";

export function heroColors(role: AppRole): [string, string] {
  // Teacher matches parent brand teal/green (not blue).
  if (role === "student") return ["#1A5560", "#2A8A7A"];
  return [colors.brandDeep, colors.brand];
}

export function accentFor(role: AppRole): string {
  // Selected tab icons: saffron yellow for parent, teacher, and student.
  void role;
  return colors.saffron;
}
