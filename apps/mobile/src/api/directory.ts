import { api } from "./client";

export type DirectorySchool = {
  id: number;
  name: string;
  name_ar?: string | null;
  slug: string;
  city?: string | null;
  country_code?: string | null;
  description?: string | null;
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
};

export type PlaceCountry = { code: string; cities: string[] };

export type GuestPlaces = {
  visitor_country: string | null;
  countries: PlaceCountry[];
};

export type GuestLesson = {
  external_id: string;
  title: string;
  category?: string | null;
  level?: string | null;
  minutes?: number | null;
  audio_url?: string | null;
};

function query(params: Record<string, string | undefined>): string {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

export const directoryApi = {
  schools(params: { q?: string; country?: string; city?: string }) {
    return api<DirectorySchool[]>(`/modules/directory/schools${query(params)}`, { auth: false });
  },
  tutors(params: { q?: string; country?: string; city?: string }) {
    return api<DirectoryTutor[]>(`/modules/directory/tutors${query(params)}`, { auth: false });
  },
  places() {
    return api<GuestPlaces>("/modules/directory/places", { auth: false });
  },
  guestLesson() {
    return api<GuestLesson>("/modules/directory/guest-lesson", { auth: false });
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
