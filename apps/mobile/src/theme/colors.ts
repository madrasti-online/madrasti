/** Design tokens from madrati-learning-hub (source of truth). */
export const colors = {
  bg: "#F7F3EB",
  bgDeep: "#EFE9DF",
  panel: "#FFFFFF",
  ink: "#1A353F",
  muted: "#6B818A",
  line: "#E4E0D6",
  brand: "#11818F",
  brandDeep: "#0d6f7a",
  brandSoft: "#E8F4F6",
  onBrand: "#FFFFFF",
  /** Bottom nav / primary solid (--m-solid). Never use ink as background. */
  solid: "#152A32",
  onSolid: "#FCFBF8",
  select: "#E4C04A",
  onSelect: "#3D3114",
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
  onHeroBg: "#FFFFFF",
  onHeroInk: "#0d6f7a",
} as const;

export type AppRole = "parent" | "teacher" | "student";

export function heroColors(role: AppRole, privateTutor = false): [string, string] {
  if (privateTutor) return ["#4A2468", "#C47A4A"];
  if (role === "teacher") return ["#1E3A6E", "#3A6FA8"];
  if (role === "student") return ["#1A5560", "#2A8A7A"];
  return [colors.brandDeep, colors.brand];
}

/** Soft page/header wash in the same family as the role hero banner. */
export function surfaceFor(role: AppRole, privateTutor = false): string {
  if (privateTutor) return "#F6F0F5"; // soft plum — matches freelancer hero
  if (role === "teacher") return "#EFF3F8"; // soft blue — school teacher
  if (role === "student") return "#EEF6F5"; // soft teal — student
  return "#EEF5F6"; // soft brand teal — parent (not cream vs teal banner)
}

export function accentFor(_role: AppRole): string {
  return colors.select;
}
