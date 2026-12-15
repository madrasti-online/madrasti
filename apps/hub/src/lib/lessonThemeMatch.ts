/**
 * Conservative step → visual theme matching for the web lesson player.
 * Does not change content schemas; only chooses presentation.
 */

export type PageTheme = "reading" | "visual" | "legacy";
export type ChoiceLayout = "cards" | "list";

const VISUAL_TEMPLATE_IDS = new Set([
  "morphology",
  "comparison",
  "letter",
  "spelling",
  "parsing",
  "nominal",
  "vocabulary",
]);

const STORY_CATEGORIES = new Set(["stories", "reading", "literature"]);

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

/** Prefer reading theme before broad visual-teaching detection. */
export function matchPageTheme(page: Record<string, unknown> | null | undefined): PageTheme {
  if (!page) return "legacy";
  const tid = str(page["template_id"]).trim().toLowerCase();
  if (tid === "reading") return "reading";
  if (VISUAL_TEMPLATE_IDS.has(tid)) return "visual";
  if (page["kind"] === "visual_teaching") return "visual";

  const defs = Array.isArray(page["definitions"]) ? page["definitions"] : [];
  const hasTeachingDefs = defs.some((d) => {
    const row = asRecord(d);
    if (!row) return false;
    const role = str(row["role"]).trim().toLowerCase();
    const label = str(row["label"]).trim();
    if (!str(row["text"]).trim()) return false;
    if (label === "هدف" || label.startsWith("هدف") || label === "التعليمات" || label === "تعليمات") {
      return false;
    }
    return Boolean(role) || Boolean(label);
  });
  if (hasTeachingDefs) return "visual";

  const body = str(page["text"] || page["sentence"]).trim();
  if (body) return "reading";
  return "legacy";
}

/** Story comprehension uses compact list cards; other MC stays as large answer cards. */
export function matchChoiceLayout(opts: {
  lessonCategory?: string | null | undefined;
  activityType?: string | null | undefined;
  activityTitle?: string | null | undefined;
  libraryMeta?: Record<string, unknown> | null | undefined;
}): ChoiceLayout {
  const cat = str(opts.libraryMeta?.["category_id"] || opts.lessonCategory)
    .trim()
    .toLowerCase();
  if (STORY_CATEGORIES.has(cat)) return "list";
  const title = str(opts.activityTitle);
  if (/فهم|استيعاب|قصة|قراءة/u.test(title)) return "list";
  return "cards";
}

/** True when definitions include distinct example / rule rows for progressive reveal. */
export function hasRevealableTeachingParts(page: Record<string, unknown> | null | undefined): boolean {
  if (!page || !Array.isArray(page["definitions"])) return false;
  let examples = 0;
  let rules = 0;
  for (const d of page["definitions"] as unknown[]) {
    const row = asRecord(d);
    if (!row || !str(row["text"]).trim()) continue;
    const role = str(row["role"]).trim().toLowerCase();
    const label = str(row["label"]).trim();
    if (role === "example" || label === "مثال" || label.startsWith("مثال")) examples += 1;
    if (role === "rule" || label === "قاعدة" || label.startsWith("قاعدة")) rules += 1;
  }
  return examples + rules >= 2;
}

/** Morphology balance only when an explicit pattern/root pair is authored. */
export function hasAuthoredBalancePair(page: Record<string, unknown> | null | undefined): boolean {
  if (!page) return false;
  const tokens = Array.isArray(page["tokens"]) ? (page["tokens"] as unknown[]) : [];
  let hasPattern = false;
  let hasRootOrForm = false;
  for (const t of tokens) {
    const row = asRecord(t);
    if (!row) continue;
    const role = str(row["role"]).trim().toLowerCase();
    if (role === "pattern") hasPattern = true;
    if (role === "root" || role === "form" || role === "past" || role === "present") hasRootOrForm = true;
  }
  if (hasPattern && hasRootOrForm) return true;
  const balance = asRecord(page["balance"]) || asRecord(page["morphology_balance"]);
  if (!balance) return false;
  return Boolean(
    str(balance["left"] || balance["word"]).trim() && str(balance["right"] || balance["pattern"]).trim(),
  );
}
