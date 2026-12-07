// Generates apps/mobile/src/theme/designTokens.ts from the zip's madrasti.css (source of truth).
const fs = require("fs");
const css = fs.readFileSync(__dirname + "/madrasti.css", "utf8");

function ok(L, C, h, A) {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const f = (x) => { x = Math.max(0, Math.min(1, x)); x = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; return Math.round(x * 255).toString(16).padStart(2, "0"); };
  const hex = "#" + f(r) + f(g) + f(bb);
  return A !== undefined && A < 1 ? hex + Math.round(A * 255).toString(16).padStart(2, "0") : hex;
}
function parseOk(str) {
  const m = str.match(/oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)%)?\s*\)/);
  if (!m) throw new Error("bad oklch " + str);
  return ok(+m[1], +m[2], +m[3], m[4] !== undefined ? +m[4] / 100 : undefined);
}
function vars(block) {
  const out = {};
  for (const m of block.matchAll(/--m-([a-z-]+):\s*(oklch\([^)]*\))/g)) out[m[1]] = parseOk(m[2]);
  return out;
}
const rootBlock = css.match(/:root\s*\{([^}]*)\}/)[1];
const darkBlock = css.match(/html\[data-theme="dark"\]\{color-scheme:dark;([^}]*)\}/)[1];
const L = vars(rootBlock);
const D = { ...L, ...vars(darkBlock) };
const studyNavL = parseOk(css.match(/:root\{--m-study-nav:(oklch\([^)]*\))/)[1]);
const studyNavD = parseOk(css.match(/html\[data-theme="dark"\]\{--m-study-nav:(oklch\([^)]*\))/)[1]);

const camel = (k) => k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const pick = (o) => {
  const keys = ["bg","bg-deep","panel","ink","muted","line","brand","brand-deep","brand-soft","on-brand","saffron","saffron-soft","saffron-ink","rose","rose-soft","sky","sky-soft","plum","plum-soft","good","good-soft","select","on-select","solid","on-solid","on-hero-bg","on-hero-ink","frame"];
  const r = {};
  for (const k of keys) r[camel(k)] = o[k];
  return r;
};
const style = (name, sel) => {
  const m = css.match(new RegExp(sel.replace(/[[\]().*]/g, "\\$&") + "\\{([^}]*)\\}"));
  return m ? vars(m[1]) : {};
};
const playfulL = style("playful", '.app-shell[data-student-style="playful"]');
const playfulD = style("playfulD", 'html[data-theme="dark"] .app-shell[data-student-style="playful"]');
const selfBgL = parseOk('oklch(0.985 0.009 206)');
const cleanBgL = parseOk('oklch(0.985 0.009 206)');
const bgD = parseOk("oklch(0.2 0.02 220)");

const out = `/* AUTO-GENERATED from the design zip (madrati-learning-hub) styles.css by .design-ref/gen-tokens.js.
 * Do not edit by hand: the zip is the source of truth. */
export const lightTokens = ${JSON.stringify(pick(L), null, 2)} as const;

export const darkTokens = ${JSON.stringify(pick(D), null, 2)} as const;

export type DesignTokens = { [K in keyof typeof lightTokens]: string };

/** --m-study-nav: bottom nav of the Self Study context. */
export const studyNav = { light: "${studyNavL}", dark: "${studyNavD}" } as const;

/** Hero backdrops: radial glow (top-right) over a 140deg linear gradient. */
export const heroStops = {
  parent: { glow: "${parseOk("oklch(0.62 0.1 200)")}", glowEnd: 55, from: "${L["brand-deep"]}", to: "${L["brand"]}" },
  teacher: { glow: "${parseOk("oklch(0.6 0.09 240)")}", glowEnd: 55, from: "${parseOk("oklch(0.33 0.07 235)")}", to: "${parseOk("oklch(0.5 0.09 225)")}" },
  student: { glow: "${parseOk("oklch(0.82 0.13 80)")}", glowEnd: 50, from: "${parseOk("oklch(0.4 0.08 200)")}", to: "${parseOk("oklch(0.56 0.1 190)")}" },
  tutor: { glow: "${parseOk("oklch(0.78 0.13 80)")}", glowEnd: 50, from: "${parseOk("oklch(0.32 0.08 320)")}", to: "${parseOk("oklch(0.48 0.12 330)")}" },
  parentDark: { glow: "${parseOk("oklch(0.5 0.09 200)")}", glowEnd: 55, from: "${parseOk("oklch(0.28 0.06 215)")}", to: "${parseOk("oklch(0.4 0.08 210)")}" },
} as const;

/** Role accent (--m-accent). */
export const roleAccent = { parent: "saffron", teacher: "sky", student: "saffron", tutor: "plum" } as const;

/** Student appearance styles (data-student-style). */
export const studentStyles = {
  clean: { light: { bg: "${cleanBgL}" }, dark: { bg: "${bgD}" } },
  playful: {
    light: ${JSON.stringify(Object.fromEntries(Object.entries(playfulL).map(([k, v]) => [camel(k), v])))},
    dark: ${JSON.stringify(Object.fromEntries(Object.entries(playfulD).map(([k, v]) => [camel(k), v])))},
  },
} as const;
export const selfStudyBg = { light: "${selfBgL}", dark: "${bgD}" } as const;

/** Shadows (--m-shadow-sm / lg), approximated for RN (iOS shadow* + Android elevation). */
export const shadows = {
  sm: { color: "${parseOk("oklch(0.3 0.04 215 / 14%)")}", offsetY: 6, radius: 18, elevation: 2 },
  lg: { color: "${parseOk("oklch(0.3 0.06 215 / 35%)")}", offsetY: 30, radius: 80, elevation: 12 },
} as const;
`;
fs.writeFileSync(process.argv[2], out);
console.log("wrote", process.argv[2]);
