/** Default illustrated covers (Arabic title baked into art) for library categories. */

const BASE = "/study/category-covers";

export type LibraryCategory = {
  id: string;
  label: string;
  cover: string;
  /** Title-box / chip bar background */
  color: string;
  /** Title text on that bar — keep high contrast (white on these hues) */
  textColor: string;
};

export const LIBRARY_CATEGORIES: LibraryCategory[] = [
  { id: "letters", label: "الحروف والكتابة", cover: `${BASE}/letters.jpg`, color: "#0D9488", textColor: "#FFFFFF" },
  { id: "grammar", label: "النحو والإعراب", cover: `${BASE}/grammar.jpg`, color: "#2563EB", textColor: "#FFFFFF" },
  { id: "morphology", label: "الصرف", cover: `${BASE}/morphology.jpg`, color: "#C026D3", textColor: "#FFFFFF" },
  { id: "spelling", label: "الإملاء", cover: `${BASE}/spelling.jpg`, color: "#D97706", textColor: "#FFFFFF" },
  { id: "stories", label: "القصص وفهم المقروء", cover: `${BASE}/stories.jpg`, color: "#E11D48", textColor: "#FFFFFF" },
  { id: "vocabulary", label: "المفردات", cover: `${BASE}/vocabulary.jpg`, color: "#0284C7", textColor: "#FFFFFF" },
  { id: "rhetoric", label: "التعبير والبلاغة", cover: `${BASE}/rhetoric.jpg`, color: "#059669", textColor: "#FFFFFF" },
  { id: "listening", label: "الاستماع والمحادثة", cover: `${BASE}/listening.jpg`, color: "#EA580C", textColor: "#FFFFFF" },
  { id: "assessment", label: "المراجعة والتقييم", cover: `${BASE}/assessment.jpg`, color: "#475569", textColor: "#FFFFFF" },
];

export const DEFAULT_CATEGORY_THEME = { color: "#64748B", textColor: "#FFFFFF" } as const;

const DEFAULT_COVER = `${BASE}/default.jpg`;

const BY_LABEL: Record<string, string> = {
  "الحروف والكتابة": `${BASE}/letters.jpg`,
  "الحروف والتأسيس": `${BASE}/letters.jpg`,
  "النحو": `${BASE}/grammar.jpg`,
  "النحو والإعراب": `${BASE}/grammar.jpg`,
  "الصرف": `${BASE}/morphology.jpg`,
  "الصرف والتصريف": `${BASE}/morphology.jpg`,
  "الإملاء": `${BASE}/spelling.jpg`,
  "الإملاء والكتابة الصحيحة": `${BASE}/spelling.jpg`,
  "القصص وفهم المقروء": `${BASE}/stories.jpg`,
  "القراءة وفهم المقروء": `${BASE}/stories.jpg`,
  "القصص وتحليل النصوص": `${BASE}/stories.jpg`,
  "المفردات": `${BASE}/vocabulary.jpg`,
  "المفردات والمعاني": `${BASE}/vocabulary.jpg`,
  "التعبير والبلاغة": `${BASE}/rhetoric.jpg`,
  "التعبير الكتابي": `${BASE}/rhetoric.jpg`,
  "البلاغة والأساليب": `${BASE}/rhetoric.jpg`,
  "التراكيب وبناء الجمل": `${BASE}/rhetoric.jpg`,
  "الأدب والشعر والعروض": `${BASE}/rhetoric.jpg`,
  "الاستماع والمحادثة": `${BASE}/listening.jpg`,
  "الاستماع والنطق والمحادثة": `${BASE}/listening.jpg`,
  "المراجعة والتقييم": `${BASE}/assessment.jpg`,
};

const BY_ID: Record<string, string> = {
  letters: `${BASE}/letters.jpg`,
  grammar: `${BASE}/grammar.jpg`,
  morphology: `${BASE}/morphology.jpg`,
  spelling: `${BASE}/spelling.jpg`,
  reading: `${BASE}/stories.jpg`,
  stories: `${BASE}/stories.jpg`,
  vocabulary: `${BASE}/vocabulary.jpg`,
  syntax: `${BASE}/rhetoric.jpg`,
  writing: `${BASE}/rhetoric.jpg`,
  rhetoric: `${BASE}/rhetoric.jpg`,
  literature: `${BASE}/rhetoric.jpg`,
  listening: `${BASE}/listening.jpg`,
  assessment: `${BASE}/assessment.jpg`,
};

export function categoryCoverUrl(category?: string | null): string {
  const raw = String(category || "").trim();
  if (!raw) return DEFAULT_COVER;
  if (BY_LABEL[raw]) return BY_LABEL[raw];
  const lower = raw.toLowerCase();
  if (BY_ID[lower]) return BY_ID[lower];
  for (const [label, url] of Object.entries(BY_LABEL)) {
    if (raw.includes(label) || label.includes(raw)) return url;
  }
  return DEFAULT_COVER;
}

/** Prefer the lesson's own cover; otherwise the illustrated category default. */
export function lessonCoverUrl(lesson: {
  cover_url?: unknown;
  category?: unknown;
}): string {
  const own = String(lesson.cover_url || "").trim();
  if (own) return own;
  return categoryCoverUrl(String(lesson.category || ""));
}

const THEME_BY_LABEL: Record<string, { color: string; textColor: string }> = Object.fromEntries(
  LIBRARY_CATEGORIES.map((c) => [c.label, { color: c.color, textColor: c.textColor }]),
);

const THEME_BY_ID: Record<string, { color: string; textColor: string }> = Object.fromEntries(
  LIBRARY_CATEGORIES.map((c) => [c.id, { color: c.color, textColor: c.textColor }]),
);

/** Resolve category title-bar colors (readable white text on approved hues). */
export function categoryTitleTheme(category?: string | null): { color: string; textColor: string } {
  const raw = String(category || "").trim();
  if (!raw) return { ...DEFAULT_CATEGORY_THEME };
  if (THEME_BY_LABEL[raw]) return THEME_BY_LABEL[raw]!;
  const lower = raw.toLowerCase();
  if (THEME_BY_ID[lower]) return THEME_BY_ID[lower]!;
  for (const c of LIBRARY_CATEGORIES) {
    if (raw.includes(c.label) || c.label.includes(raw)) {
      return { color: c.color, textColor: c.textColor };
    }
  }
  // Alias labels used in BY_LABEL covers
  const aliases: Record<string, string> = {
    "الحروف والتأسيس": "letters",
    النحو: "grammar",
    "الصرف والتصريف": "morphology",
    "الإملاء والكتابة الصحيحة": "spelling",
    "القراءة وفهم المقروء": "stories",
    "القصص وتحليل النصوص": "stories",
    "المفردات والمعاني": "vocabulary",
    "التعبير الكتابي": "rhetoric",
    "البلاغة والأساليب": "rhetoric",
    "التراكيب وبناء الجمل": "rhetoric",
    "الأدب والشعر والعروض": "rhetoric",
    "الاستماع والنطق والمحادثة": "listening",
  };
  const aid = aliases[raw];
  if (aid && THEME_BY_ID[aid]) return THEME_BY_ID[aid]!;
  return { ...DEFAULT_CATEGORY_THEME };
}

/** Inline style for lesson/category title bars. */
export function categoryTitleStyle(category?: string | null): {
  background: string;
  color: string;
} {
  const t = categoryTitleTheme(category);
  return { background: t.color, color: t.textColor };
}

/** Map a lesson category string (label or id) onto a LIBRARY_CATEGORIES id. */
export function resolveLibraryCategoryId(category?: string | null): string | null {
  const raw = String(category || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  for (const c of LIBRARY_CATEGORIES) {
    if (c.id === lower || c.label === raw) return c.id;
  }
  const aliases: Record<string, string> = {
    "الحروف والتأسيس": "letters",
    النحو: "grammar",
    "الصرف والتصريف": "morphology",
    "الإملاء والكتابة الصحيحة": "spelling",
    "القراءة وفهم المقروء": "stories",
    "القصص وتحليل النصوص": "stories",
    "المفردات والمعاني": "vocabulary",
    "التعبير الكتابي": "rhetoric",
    "البلاغة والأساليب": "rhetoric",
    "التراكيب وبناء الجمل": "rhetoric",
    "الأدب والشعر والعروض": "rhetoric",
    writing: "rhetoric",
    syntax: "rhetoric",
    literature: "rhetoric",
    reading: "stories",
    "الاستماع والنطق والمحادثة": "listening",
  };
  if (aliases[raw]) return aliases[raw]!;
  if (aliases[lower]) return aliases[lower]!;
  for (const c of LIBRARY_CATEGORIES) {
    if (raw.includes(c.label) || c.label.includes(raw)) return c.id;
  }
  if (BY_ID[lower]) return lower;
  return null;
}
