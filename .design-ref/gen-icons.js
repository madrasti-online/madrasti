// Extracts every `name:`<svg viewBox="0 0 24 24">…</svg>`` icon from the zip's madrasti.js
// into apps/mobile/src/components/icons/iconData.ts (source of truth: the design zip).
const fs = require("fs");
const js = fs.readFileSync(__dirname + "/madrasti.js", "utf8");
const re = /([A-Za-z0-9_]+):\s*`<svg viewBox="0 0 24 24">(.*?)<\/svg>`/g;
const icons = {};
let m;
while ((m = re.exec(js))) icons[m[1]] = m[2];
const names = Object.keys(icons);
const out = `/* AUTO-GENERATED from the design zip (public/madrasti.js) by .design-ref/gen-icons.js.
 * Inner SVG markup of each 24x24 stroke icon. Do not edit by hand. */
export const ICON_DATA = ${JSON.stringify(icons, null, 2)} as const;

export type IconName = ${names.map((n) => JSON.stringify(n)).join(" | ")};
`;
fs.writeFileSync(process.argv[2], out);
console.log(names.length + " icons:", names.join(", "));
