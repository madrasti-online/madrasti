import { API_BASE } from "@/lib/api";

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

export type GuestLessonCard = {
  external_id: string;
  title: string;
  category?: string | null;
  minutes?: number | null;
  pages?: number | null;
  questions?: number | null;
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
  next_external_id?: string | null;
};

export type GuestQuranVerse = {
  verse_number: number;
  verse_key: string;
  text_uthmani: string;
  words: Array<{ position?: number | null; text: string }>;
};

export type GuestQuranPart = {
  chapter: number;
  verse_from?: number | null;
  verse_to?: number | null;
  name_arabic?: string | null;
  name_simple?: string | null;
  verses_count?: number | null;
  revelation_place?: string | null;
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
  }>;
  edition?: { id: number; language: string; name: string } | null;
  meanings?: Record<string, string>;
  verse_from?: number | null;
  verse_to?: number | null;
  next_chapter?: number | null;
  next_verse_from?: number | null;
  next_verse_to?: number | null;
};

export type GuestTranslation = { id: number; language: string; name: string };

function query(params: Record<string, string | undefined>): string {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

async function guestFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`Guest API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

export function mediaUrl(raw?: string | null): string {
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  const root = API_BASE.replace(/\/api\/v1\/?$/, "");
  return raw.startsWith("/") ? `${root}${raw}` : raw;
}

export const guestDemoApi = {
  lessons() {
    return guestFetch<{ lessons: GuestLessonCard[] }>("/modules/directory/guest-lessons");
  },
  lesson(externalId?: string) {
    return guestFetch<GuestLesson>(
      `/modules/directory/guest-lesson${query({ external_id: externalId })}`,
    );
  },
  lessonCheck(body: {
    activity_id: number;
    question_index: number;
    option_index?: number;
    token_ids?: string[];
    external_id?: string;
  }) {
    return guestFetch<{ correct: boolean }>("/modules/directory/guest-lesson/check", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  quranParts() {
    return guestFetch<{ parts: GuestQuranPart[] }>("/modules/directory/guest-quran/parts");
  },
  quran(chapter?: number, verseFrom?: number | null, verseTo?: number | null) {
    return guestFetch<GuestQuran>(
      `/modules/directory/guest-quran${query({
        chapter: chapter ? String(chapter) : undefined,
        verse_from: verseFrom ? String(verseFrom) : undefined,
        verse_to: verseTo ? String(verseTo) : undefined,
      })}`,
    );
  },
  translations() {
    return guestFetch<{ editions: GuestTranslation[] }>("/modules/directory/guest-quran/translations");
  },
  translation(editionId: number, chapter?: number) {
    return guestFetch<{ edition: GuestTranslation; meanings: Record<string, string> }>(
      `/modules/directory/guest-quran/translations/${editionId}${query({
        chapter: chapter ? String(chapter) : undefined,
      })}`,
    );
  },
};
