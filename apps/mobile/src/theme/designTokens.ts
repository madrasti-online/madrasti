/* AUTO-GENERATED from the design zip (madrati-learning-hub) styles.css by .design-ref/gen-tokens.js.
 * Do not edit by hand: the zip is the source of truth. */
export const lightTokens = {
  "bg": "#faf6ee",
  "bgDeep": "#f1eadc",
  "panel": "#ffffff",
  "ink": "#07232a",
  "muted": "#62767b",
  "line": "#d6e4e5",
  "brand": "#007787",
  "brandDeep": "#004655",
  "brandSoft": "#dcf4f5",
  "onBrand": "#fdfcf8",
  "saffron": "#f2af48",
  "saffronSoft": "#fef0d4",
  "saffronInk": "#905211",
  "rose": "#c8626d",
  "roseSoft": "#ffeded",
  "sky": "#4f7eae",
  "skySoft": "#ebf3fc",
  "plum": "#83609d",
  "plumSoft": "#f6eefc",
  "good": "#308e63",
  "goodSoft": "#dbf6e7",
  "select": "#f7c243",
  "onSelect": "#2d1a0a",
  "solid": "#07232a",
  "onSolid": "#fdfcf8",
  "onHeroBg": "#ffffff",
  "onHeroInk": "#004655",
  "frame": "#07232a"
} as const;

export const darkTokens = {
  "bg": "#0b181c",
  "bgDeep": "#050f13",
  "panel": "#152429",
  "ink": "#eeebe4",
  "muted": "#97a8ac",
  "line": "#2a383c",
  "brand": "#48b7bd",
  "brandDeep": "#83d4d8",
  "brandSoft": "#113437",
  "onBrand": "#fdfcf8",
  "saffron": "#f2af48",
  "saffronSoft": "#422f13",
  "saffronInk": "#fac871",
  "rose": "#ec8a92",
  "roseSoft": "#462528",
  "sky": "#85b6e9",
  "skySoft": "#1e2f41",
  "plum": "#c99edd",
  "plumSoft": "#37263f",
  "good": "#73cd9f",
  "goodSoft": "#173526",
  "select": "#f7c243",
  "onSelect": "#2d1a0a",
  "solid": "#253c42",
  "onSolid": "#f8f5ef",
  "onHeroBg": "#ffffff",
  "onHeroInk": "#004655",
  "frame": "#010405"
} as const;

export type DesignTokens = { [K in keyof typeof lightTokens]: string };

/** --m-study-nav: bottom nav of the Self Study context. */
export const studyNav = { light: "#006e7a", dark: "#004c55" } as const;

/** Hero backdrops: radial glow (top-right) over a 140deg linear gradient. */
export const heroStops = {
  parent: { glow: "#1c989e", glowEnd: 55, from: "#004655", to: "#007787" },
  teacher: { glow: "#4a87b1", glowEnd: 55, from: "#003a54", to: "#116d8a" },
  student: { glow: "#f0ba59", glowEnd: 50, from: "#005459", to: "#008781" },
  tutor: { glow: "#e3ad4b", glowEnd: 50, from: "#44234c", to: "#82417d" },
  parentDark: { glow: "#007277", glowEnd: 55, from: "#00303b", to: "#00535f" },
} as const;

/** Role accent (--m-accent). */
export const roleAccent = { parent: "saffron", teacher: "sky", student: "saffron", tutor: "plum" } as const;

/** Student appearance styles (data-student-style). */
export const studentStyles = {
  clean: { light: { bg: "#f4fcfd" }, dark: { bg: "#0b181c" } },
  playful: {
    light: {"bg":"#eefcfb","brandSoft":"#d2f3ee","skySoft":"#dbeefe","roseSoft":"#ffe4e6"},
    dark: {"bg":"#091c1c","brandSoft":"#0c3531","skySoft":"#1c3041","roseSoft":"#462528"},
  },
} as const;
export const selfStudyBg = { light: "#f4fcfd", dark: "#0b181c" } as const;

/** Shadows (--m-shadow-sm / lg), approximated for RN (iOS shadow* + Android elevation). */
export const shadows = {
  sm: { color: "#12333a24", offsetY: 6, radius: 18, elevation: 2 },
  lg: { color: "#00354059", offsetY: 30, radius: 80, elevation: 12 },
} as const;
