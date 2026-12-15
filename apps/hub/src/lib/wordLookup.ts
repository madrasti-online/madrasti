/**
 * Word lookup (tap Arabic word → hear + English meaning).
 *
 * Consumes optional additive page fields only — does not invent meanings or audio.
 * Lookup is enabled for a page/language only when every eligible occurrence is covered.
 *
 * Expected optional shape on a page (free-form JSON, not a schema change):
 *   word_lookup: {
 *     language: "en",
 *     reviewed: true,
 *     occurrences: [
 *       { index: 0, text: "كَتَبَ", meaning_en: "he wrote",
 *         audio_url?: string, start?: number, end?: number }
 *     ]
 *   }
 * Or flat: word_glosses: [{ index, text, meaning_en, audio_url?, start?, end? }]
 */

import type { WordTiming } from "@/components/study/WordHighlightNarration";

export type WordOccurrenceGloss = {
  index: number;
  text: string;
  meaning_en: string;
  audio_url?: string | undefined;
  start?: number | null | undefined;
  end?: number | null | undefined;
};

export type WordLookupBundle = {
  language: "en";
  reviewed: boolean;
  occurrences: WordOccurrenceGloss[];
  /** True only when every eligible word occurrence has meaning + pronunciation. */
  complete: boolean;
  eligibleCount: number;
  coveredCount: number;
};

export type WordLookupResolveOpts = {
  text?: string | undefined;
  wordTimings?: WordTiming[] | null | undefined;
  audioUrl?: string | null | undefined;
  language?: "en" | undefined;
  /** Hidden listening passages must not expose word meanings before reveal. */
  allowLookup?: boolean | undefined;
};

const AR_WORD = /[\u0600-\u06FF0-9]+(?:[ـ\u064B-\u0652\u0670]*[\u0600-\u06FF0-9]+)*/g;

export function tokenizeArabicWords(text: string): string[] {
  const words: string[] = [];
  const normalized = String(text || "").replace(/\r\n/g, "\n");
  for (const line of normalized.split("\n")) {
    const re = new RegExp(AR_WORD.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) words.push(m[0]);
  }
  return words;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function normalizeOccurrence(raw: unknown, fallbackIndex: number): WordOccurrenceGloss | null {
  const row = asRecord(raw);
  if (!row) return null;
  const text = str(row["text"]).trim();
  const meaning = str(row["meaning_en"] || row["meaning"] || row["gloss_en"]).trim();
  if (!text || !meaning) return null;
  const index = Number.isFinite(Number(row["index"])) ? Number(row["index"]) : fallbackIndex;
  const audio_url = str(row["audio_url"] || row["clip_url"]).trim() || undefined;
  const start = row["start"] == null || row["start"] === "" ? null : Number(row["start"]);
  const end = row["end"] == null || row["end"] === "" ? null : Number(row["end"]);
  return {
    index,
    text,
    meaning_en: meaning,
    audio_url,
    start: Number.isFinite(start as number) ? (start as number) : null,
    end: Number.isFinite(end as number) ? (end as number) : null,
  };
}

function collectRawOccurrences(page: Record<string, unknown>): unknown[] {
  const nested = asRecord(page["word_lookup"]);
  if (nested && Array.isArray(nested["occurrences"])) return nested["occurrences"] as unknown[];
  if (Array.isArray(page["word_glosses"])) return page["word_glosses"] as unknown[];
  if (Array.isArray(page["word_translations"])) return page["word_translations"] as unknown[];
  return [];
}

function hasPronunciation(
  gloss: WordOccurrenceGloss,
  timings: WordTiming[] | null | undefined,
  pageAudioUrl: string | null | undefined,
): boolean {
  if (gloss.audio_url) return true;
  if (
    pageAudioUrl &&
    gloss.start != null &&
    gloss.end != null &&
    Number.isFinite(gloss.start) &&
    Number.isFinite(gloss.end) &&
    gloss.end > gloss.start
  ) {
    return true;
  }
  const timed = timings?.[gloss.index];
  if (
    pageAudioUrl &&
    timed &&
    timed.start != null &&
    timed.end != null &&
    Number.isFinite(timed.start) &&
    Number.isFinite(timed.end) &&
    timed.end > timed.start
  ) {
    return true;
  }
  return false;
}

/**
 * Build a lookup bundle for English. Returns complete=false (and empty enablement)
 * unless every eligible Arabic word occurrence has a reviewed meaning and pronunciation.
 */
export function resolveWordLookup(
  page: Record<string, unknown> | null | undefined,
  opts?: WordLookupResolveOpts,
): WordLookupBundle | null {
  if (!page || opts?.allowLookup === false) return null;
  const language = opts?.language || "en";
  if (language !== "en") return null;

  const nested = asRecord(page["word_lookup"]);
  const reviewed =
    nested?.["reviewed"] === true ||
    page["word_lookup_reviewed"] === true ||
    page["glosses_reviewed"] === true;
  if (!reviewed) return null;

  const text = str(opts?.text || page["text"] || page["sentence"] || page["recording_script_ar"]);
  const eligible = tokenizeArabicWords(text);
  if (!eligible.length) return null;

  const raw = collectRawOccurrences(page);
  const byIndex = new Map<number, WordOccurrenceGloss>();
  raw.forEach((item, i) => {
    const gloss = normalizeOccurrence(item, i);
    if (gloss) byIndex.set(gloss.index, gloss);
  });

  const pageAudio = str(opts?.audioUrl || page["audio"] || page["audio_url"]).trim() || null;
  const timings = opts?.wordTimings || null;
  const covered: WordOccurrenceGloss[] = [];

  for (let i = 0; i < eligible.length; i++) {
    const gloss = byIndex.get(i);
    if (!gloss) continue;
    // Occurrence text must match the rendered word (diacritics preserved as authored).
    if (gloss.text !== eligible[i]) continue;
    if (!hasPronunciation(gloss, timings, pageAudio)) continue;
    // Fill segment from timings when gloss only has meaning + page audio.
    if (!gloss.audio_url && (gloss.start == null || gloss.end == null) && timings?.[i]) {
      const t = timings[i];
      if (t && t.start != null && t.end != null) {
        covered.push({ ...gloss, start: t.start, end: t.end });
        continue;
      }
    }
    covered.push(gloss);
  }

  const complete = reviewed && covered.length === eligible.length && eligible.length > 0;
  return {
    language: "en",
    reviewed,
    occurrences: covered,
    complete,
    eligibleCount: eligible.length,
    coveredCount: covered.length,
  };
}

export function glossForOccurrence(
  bundle: WordLookupBundle | null | undefined,
  index: number,
): WordOccurrenceGloss | null {
  if (!bundle?.complete) return null;
  return bundle.occurrences.find((o) => o.index === index) || null;
}
