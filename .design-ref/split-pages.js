// Splits the zip's madrasti.js into one file per top-level function so each screen can be read in isolation.
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "madrasti.js"), "utf8").replace(/\r/g, "");
const outDir = path.join(__dirname, "pages");
fs.mkdirSync(outDir, { recursive: true });

function matchBrace(s, open) {
  let depth = 0, i = open;
  const stack = []; // template literal nesting
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"') {
      const q = c; i++;
      while (i < s.length && s[i] !== q) { if (s[i] === "\\") i++; i++; }
    } else if (c === "`") {
      i++;
      while (i < s.length && s[i] !== "`") {
        if (s[i] === "\\") { i++; }
        else if (s[i] === "$" && s[i + 1] === "{") {
          const end = matchBrace(s, i + 1);
          i = end;
        }
        i++;
      }
    } else if (c === "/" && s[i + 1] !== "/" && s[i + 1] !== "*" && /[(,=:\[!&|?{};]\s*$/.test(s.slice(Math.max(0, i - 6), i))) {
      // regex literal
      i++;
      let cls = false;
      while (i < s.length && (s[i] !== "/" || cls)) { if (s[i] === "\\") i++; else if (s[i] === "[") cls = true; else if (s[i] === "]") cls = false; i++; }
    } else if (c === "/" && s[i + 1] === "/") {
      while (i < s.length && s[i] !== "\n") i++;
    } else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return i; }
  }
  return i;
}

const re = /(?:^|\n)(function\s+([A-Za-z0-9_$]+)\s*\([^)]*\)\s*)\{/g;
let m; const index = [];
while ((m = re.exec(src))) {
  const start = m.index + (src[m.index] === "\n" ? 1 : 0);
  const open = src.indexOf("{", m.index + m[1].length - 1 + (src[m.index] === "\n" ? 1 : 0));
  const end = matchBrace(src, open);
  const body = src.slice(start, end + 1);
  index.push({ name: m[2], bytes: body.length });
  fs.writeFileSync(path.join(outDir, m[2] + ".js"), body + "\n");
  re.lastIndex = end;
}
fs.writeFileSync(path.join(outDir, "_INDEX.txt"), index.map((x) => `${x.name}\t${x.bytes}`).join("\n"));
console.log(index.length + " functions");

