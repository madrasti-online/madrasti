import { api } from "./client";
import { getApiBaseUrl } from "./config";

export type DirectorySchool = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  address?: string | null;
  description?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
  cover_image_url?: string | null;
  gallery?: string[];
  latitude?: number | null;
  longitude?: number | null;
  classes?: Array<{ id: number; name?: string | null; year_label?: string | null }>;
};

export type DirectoryTutor = {
  id: number;
  display_name: string;
  display_name_ar?: string | null;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  subjects?: string | null;
  bio?: string | null;
  photo_url?: string | null;
  rate_from_gbp?: number | null;
  rate_label?: string | null;
};

export type PlaceCountry = { code: string; cities: string[] };

export type GuestPlaces = {
  visitor_country: string | null;
  countries: PlaceCountry[];
};

export type GuestLessonPage = {
  title: string;
  text: string;
  image_url?: string | null;
  audio_url?: string | null;
};

export type GuestTask = {
  id: number;
  question_index: number;
  kind: "choice" | "order";
  prompt: string;
  options?: string[];
  tokens?: Array<{ id: string; text: string }>;
};

export type GuestLesson = {
  id: number;
  external_id: string;
  title: string;
  category?: string | null;
  level?: string | null;
  minutes?: number | null;
  pages: GuestLessonPage[];
  activities: GuestTask[];
};

export type GuestQuranVerse = {
  verse_number: number;
  verse_key: string;
  text_uthmani: string;
  words: Array<{ position?: number | null; text: string }>;
};

export type GuestQuran = {
  chapter_number: number;
  name_arabic?: string | null;
  name_simple?: string | null;
  audio_url?: string | null;
  verses: GuestQuranVerse[];
  timestamps: Array<{
    verse_number?: number | null;
    verse_key?: string | null;
    timestamp_from?: number | null;
    timestamp_to?: number | null;
    segments?: number[][];
  }>;
  edition?: { id: number; language: string; name: string } | null;
  meanings?: Record<string, string>;
};

export type GuestTranslation = { id: number; language: string; name: string };

export function mediaUrl(raw?: string | null): string {
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  const root = getApiBaseUrl().replace(/\/api\/v1\/?$/, "");
  return raw.startsWith("/") ? `${root}${raw}` : raw;
}

function query(params: Record<string, string | undefined>): string {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export const directoryApi = {
  schools(params: { q?: string; country?: string; city?: string; limit?: string }) {
    return api<DirectorySchool[]>(`/modules/directory/schools${query(params)}`, { auth: false });
  },
  school(slug: string) {
    return api<DirectorySchool>(`/modules/directory/schools/${encodeURIComponent(slug)}`, { auth: false });
  },
  tutors(params: { q?: string; country?: string; city?: string; limit?: string }) {
    return api<DirectoryTutor[]>(`/modules/directory/tutors${query(params)}`, { auth: false });
  },
  tutor(slug: string) {
    return api<DirectoryTutor>(`/modules/directory/tutors/${encodeURIComponent(slug)}`, { auth: false });
  },
  places() {
    return api<GuestPlaces>("/modules/directory/places", { auth: false });
  },
  guestLesson() {
    return api<GuestLesson>("/modules/directory/guest-lesson", { auth: false });
  },
  guestLessonCheck(body: { activity_id: number; question_index: number; option_index?: number; token_ids?: string[] }) {
    return api<{ correct: boolean }>("/modules/directory/guest-lesson/check", {
      auth: false,
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  guestQuran() {
    return api<GuestQuran>("/modules/directory/guest-quran", { auth: false });
  },
  guestQuranTranslations() {
    return api<{ editions: GuestTranslation[] }>("/modules/directory/guest-quran/translations", { auth: false });
  },
  guestQuranTranslation(editionId: number) {
    return api<{ edition: GuestTranslation; meanings: Record<string, string> }>(
      `/modules/directory/guest-quran/translations/${editionId}`,
      { auth: false },
    );
  },
};

/** Prefer the places endpoint. If it is not on the server yet, build the same list from public listings. */
export async function loadGuestPlaces(): Promise<GuestPlaces> {
  try {
    return await directoryApi.places();
  } catch {
    const [schools, tutors] = await Promise.all([directoryApi.schools({}), directoryApi.tutors({})]);
    const map = new Map<string, Set<string>>();
    for (const row of [...schools, ...tutors]) {
      const code = (row.country_code || "").trim().toUpperCase();
      if (code.length !== 2) continue;
      if (!map.has(code)) map.set(code, new Set());
      const city = (row.city || "").trim();
      if (city) map.get(code)?.add(city);
    }
    return {
      visitor_country: null,
      countries: [...map.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, cities]) => ({ code, cities: [...cities].sort() })),
    };
  }
}

export function countryLabel(code: string, locale: string): string {
  const upper = code.trim().toUpperCase();
  try {
    const name = new Intl.DisplayNames([locale === "ar" ? "ar" : "en"], { type: "region" }).of(upper);
    if (name && name !== upper) return name;
  } catch {
    /* Hermes without DisplayNames */
  }
  return upper === "GB" ? (locale === "ar" ? "المملكة المتحدة" : "United Kingdom") : upper;
}
