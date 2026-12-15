import { queryReadonly, type RowDataPacket } from "../db.js";

type ChapterRow = RowDataPacket & {
  chapter_number: number;
  name_arabic: string;
  name_simple: string;
  name_complex: string | null;
  verses_count: number;
  revelation_place: string | null;
};

type VerseRow = RowDataPacket & {
  verse_key: string;
  verse_number: number;
  text_uthmani: string;
  chapter_number: number;
};

type ReciterRow = RowDataPacket & {
  id: number;
  provider_reciter_id: number;
  name_en: string | null;
  name_ar: string | null;
  enabled_listening: number | boolean;
  enabled_sync_memorisation: number | boolean;
  is_default: number | boolean;
};

async function resolveQuranEnvironment(): Promise<string | null> {
  const preferred = await queryReadonly<RowDataPacket[]>(
    `SELECT environment, COUNT(*) AS c FROM quran_chapters
     GROUP BY environment ORDER BY (environment = 'production') DESC, c DESC LIMIT 1`,
  );
  return preferred[0]?.environment ? String(preferred[0].environment) : null;
}

export async function getQuranStructure() {
  const environment = await resolveQuranEnvironment();
  const chapters = environment
    ? await queryReadonly<ChapterRow[]>(
        `SELECT chapter_number, name_arabic, name_simple, name_complex, verses_count, revelation_place
         FROM quran_chapters
         WHERE environment = ?
         ORDER BY chapter_number`,
        [environment],
      )
    : [];

  const reciters = await queryReadonly<ReciterRow[]>(
    `SELECT id, provider_reciter_id, name_en, name_ar, enabled_listening, enabled_sync_memorisation, is_default
     FROM quran_reciters
     ORDER BY is_default DESC, id ASC
     LIMIT 50`,
  );

  return {
    surahs: chapters.map((c) => ({
      number: c.chapter_number,
      name_arabic: c.name_arabic,
      transliteration: c.name_simple,
      english_name: c.name_complex || c.name_simple,
      total_ayahs: c.verses_count,
      revelation_type: c.revelation_place,
    })),
    environment: environment ?? null,
    surah_count: chapters.length,
    reciters: reciters.map((r) => ({
      id: r.id,
      provider_reciter_id: r.provider_reciter_id,
      name_en: r.name_en,
      name_ar: r.name_ar,
      enabled_listening: Boolean(r.enabled_listening),
      enabled_sync_memorisation: Boolean(r.enabled_sync_memorisation),
      is_default: Boolean(r.is_default),
    })),
    audio_url_pattern:
      process.env.QF_AUDIO_PATTERN ||
      "GET /chapter_recitations/{provider_reciter_id}/{chapter_number} → audio_file.audio_url (+ timestamps)",
    notes: [
      "Arabic Uthmani text is stored locally in quran_verses.",
      "Translations are fetched live from Quran Foundation APIs (not stored as local tafsir rows).",
      "Tafsir is not implemented in the Madrasti API today — do not invent tafsir content.",
      ...(chapters.length
        ? []
        : [
            "quran_chapters is empty in this database — point DATABASE_URL at a synced environment (Content Sync) to load Surah listings.",
          ]),
    ],
  };
}

export async function getAyahSample(surahNumber: number, startAyah = 1, count = 5) {
  const surah = Number(surahNumber);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    throw new Error("surah_number must be an integer 1–114");
  }
  const start = Math.max(1, Number(startAyah) || 1);
  const n = Math.max(1, Math.min(Number(count) || 5, 20));

  const environment = await resolveQuranEnvironment();
  if (!environment) {
    return {
      surah: { number: surah },
      ayahs: [],
      audio: { default_reciter: null, chapter_audio_pattern: null, resolved_via: null },
      notes: [
        "No quran_chapters/quran_verses rows in this database. Sync Quran Content API data or use production DATABASE_URL.",
      ],
    };
  }

  const verses = await queryReadonly<VerseRow[]>(
    `SELECT verse_key, verse_number, text_uthmani, chapter_number
     FROM quran_verses
     WHERE environment = ? AND chapter_number = ? AND verse_number >= ?
     ORDER BY verse_number
     LIMIT ?`,
    [environment, surah, start, n],
  );

  const chapter = await queryReadonly<ChapterRow[]>(
    `SELECT chapter_number, name_arabic, name_simple, name_complex, verses_count, revelation_place
     FROM quran_chapters
     WHERE environment = ? AND chapter_number = ?
     LIMIT 1`,
    [environment, surah],
  );

  const defaultReciter = await queryReadonly<ReciterRow[]>(
    `SELECT id, provider_reciter_id, name_en, name_ar, is_default
     FROM quran_reciters
     WHERE is_default = 1
     LIMIT 1`,
  );

  const providerId = defaultReciter[0]?.provider_reciter_id ?? null;
  const live = await fetchGuestQuranEnrichment(surah, start, start + n - 1);

  return {
    surah: chapter[0]
      ? {
          number: chapter[0].chapter_number,
          name_arabic: chapter[0].name_arabic,
          transliteration: chapter[0].name_simple,
          english_name: chapter[0].name_complex || chapter[0].name_simple,
          total_ayahs: chapter[0].verses_count,
          revelation_type: chapter[0].revelation_place,
        }
      : { number: surah },
    ayahs: verses.map((v) => {
      const key = v.verse_key;
      const translation =
        live.meanings[key] ||
        live.meanings[String(v.verse_number)] ||
        null;
      return {
        verse_key: key,
        ayah_number: v.verse_number,
        arabic_uthmani: v.text_uthmani,
        translation,
        tafsir_snippet: null,
        translation_edition: live.edition,
        tafsir_note: "Tafsir is not available in this product database.",
      };
    }),
    audio: {
      audio_url: live.audio_url,
      default_reciter: defaultReciter[0]
        ? {
            id: defaultReciter[0].id,
            provider_reciter_id: defaultReciter[0].provider_reciter_id,
            name_en: defaultReciter[0].name_en,
            name_ar: defaultReciter[0].name_ar,
          }
        : null,
      chapter_audio_pattern: providerId
        ? `/chapter_recitations/${providerId}/${surah}`
        : "/chapter_recitations/{provider_reciter_id}/{chapter_number}",
      resolved_via: live.audio_url
        ? "Madrasti guest-quran / Quran Foundation chapter recitation"
        : "Quran Foundation Content API through Madrasti /modules/quran player",
    },
    enrichment_notes: live.notes,
  };
}

/** Optional live translations + audio via local Madrasti API (production). */
async function fetchGuestQuranEnrichment(
  chapter: number,
  verseFrom: number,
  verseTo: number,
): Promise<{
  meanings: Record<string, string>;
  edition: { id: number; language: string; name: string } | null;
  audio_url: string | null;
  notes: string[];
}> {
  const base = (process.env.API_INTERNAL_URL || process.env.MADRASTI_API_URL || "").replace(/\/$/, "");
  if (!base) {
    return {
      meanings: {},
      edition: null,
      audio_url: null,
      notes: [
        "Set API_INTERNAL_URL=http://127.0.0.1:8010 to enrich ayahs with live English translations + audio_url from the Madrasti API.",
      ],
    };
  }

  const notes: string[] = [];
  try {
    const url =
      `${base}/api/v1/modules/directory/guest-quran` +
      `?chapter=${chapter}&verse_from=${verseFrom}&verse_to=${verseTo}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) {
      notes.push(
        `guest-quran returned ${res.status} (free-demo chapters only on that endpoint). Arabic text still comes from the DB.`,
      );
      return { meanings: {}, edition: null, audio_url: null, notes };
    }
    const data = (await res.json()) as {
      meanings?: Record<string, string>;
      edition?: { id: number; language: string; name: string } | null;
      audio_url?: string | null;
    };
    notes.push("Translations/audio enriched from Madrasti guest-quran (Quran Foundation-backed).");
    return {
      meanings: data.meanings && typeof data.meanings === "object" ? data.meanings : {},
      edition: data.edition ?? null,
      audio_url: data.audio_url ?? null,
      notes,
    };
  } catch (err) {
    notes.push(`guest-quran enrichment failed: ${err instanceof Error ? err.message : String(err)}`);
    return { meanings: {}, edition: null, audio_url: null, notes };
  }
}
