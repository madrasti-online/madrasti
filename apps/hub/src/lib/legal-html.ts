/** Allowlist sanitizer for admin-authored legal HTML (SSR-safe). */

const ALLOWED = new Set([
  "a",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "br",
  "p",
  "div",
  "span",
  "ul",
  "ol",
  "li",
  "h2",
  "h3",
  "h4",
  "blockquote",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
  "sup",
  "sub",
]);

const VOID = new Set(["br", "hr"]);

export function escapeText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Convert legacy plain paragraphs into simple HTML for the admin editor. */
export function plainBodyToHtml(body: string[]): string {
  if (!body.length) return "";
  const chunks: string[] = [];
  let list: string[] = [];
  const flushList = () => {
    if (!list.length) return;
    chunks.push(`<ul>\n${list.map((item) => `  <li>${escapeText(item)}</li>`).join("\n")}\n</ul>`);
    list = [];
  };
  for (const line of body) {
    if (line.startsWith("• ")) {
      list.push(line.slice(2));
    } else {
      flushList();
      chunks.push(`<p>${escapeText(line)}</p>`);
    }
  }
  flushList();
  return chunks.join("\n");
}

function isSafeHref(value: string): boolean {
  const v = value.trim().toLowerCase();
  return (
    v.startsWith("http://") ||
    v.startsWith("https://") ||
    v.startsWith("mailto:") ||
    v.startsWith("/") ||
    v.startsWith("#")
  );
}

function sanitizeAttrs(tag: string, raw: string): string {
  const out: string[] = [];
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const name = m[1].toLowerCase();
    const value = m[3] ?? m[4] ?? m[5] ?? "";
    if (name.startsWith("on") || name === "style") continue;
    if (tag === "a" && name === "href") {
      if (!isSafeHref(value)) continue;
      out.push(`href="${escapeText(value)}"`);
      continue;
    }
    if (tag === "a" && (name === "title" || name === "target" || name === "rel")) {
      if (name === "target") {
        out.push(`target="_blank"`, `rel="noopener noreferrer"`);
      } else if (name === "rel") {
        out.push(`rel="noopener noreferrer"`);
      } else {
        out.push(`title="${escapeText(value)}"`);
      }
      continue;
    }
    if ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan") && /^\d+$/.test(value)) {
      out.push(`${name}="${value}"`);
      continue;
    }
    if (name === "class" && /^[a-zA-Z0-9 _:-]+$/.test(value)) {
      out.push(`class="${escapeText(value)}"`);
    }
  }
  return out.length ? ` ${out.join(" ")}` : "";
}

/**
 * Keep common formatting tags; drop scripts/styles/event handlers.
 * Works in SSR (no DOM).
 */
export function sanitizeLegalHtml(input: string): string {
  if (!input) return "";
  let html = input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");

  html = html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g, (full, rawTag: string, attrs: string) => {
    const closing = full.startsWith("</");
    const tag = rawTag.toLowerCase();
    if (!ALLOWED.has(tag)) return "";
    if (closing) return `</${tag}>`;
    if (VOID.has(tag)) return `<${tag}>`;
    const selfClosing = /\/>\s*$/.test(full);
    const safeAttrs = sanitizeAttrs(tag, attrs || "");
    if (selfClosing && VOID.has(tag)) return `<${tag}>`;
    return `<${tag}${safeAttrs}>`;
  });

  return html.trim();
}

export function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value);
}

/** Prefer section.html; otherwise build from plain body lines. */
export function sectionHtml(section: { html?: string; body?: string[] }): string {
  const html = (section.html || "").trim();
  if (html) return sanitizeLegalHtml(html);
  return sanitizeLegalHtml(plainBodyToHtml(section.body || []));
}
