import { useEffect, useState } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useLang } from "@/lib/i18n";
import { QuranTranslationPicker } from "./QuranTranslationPicker";
import {
  fetchTranslationEditions,
  fetchVerseTranslations,
  type TranslationEdition,
} from "./quran-translation-api";
import { languageTag } from "./translation-languages";

const STORAGE_KEY = "madrasti.quran.translation.edition.v1";
const NO_EDITIONS: TranslationEdition[] = [];
const NO_VERSES: Record<string, string> = {};

function useEditionPreference() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    try {
      setId(window.localStorage.getItem(STORAGE_KEY) || null);
    } catch {
      // Private browsing or a restricted iframe: selection still works in memory.
    }
    const sync = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) setId(event.newValue || null);
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const select = (value: string | null) => {
    setId(value);
    try {
      if (value) window.localStorage.setItem(STORAGE_KEY, value);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Keep the user's choice for this player even when storage is disabled.
    }
  };
  return [id, select] as const;
}

/**
 * Standalone companion to the Arabic/audio player. Mount `picker` among the top
 * controls and read `data[verse.verse_key]`, attributing it to `edition?.name`.
 * Pass enabled=false to hide the picker and translated text without forgetting
 * the preference. The app's QueryClientProvider owns request cancellation/cache.
 */
export function useQuranTranslation(chapter: number, enabled = true) {
  const { lang } = useLang();
  const ar = lang === "ar";
  const [open, setOpen] = useState(false);
  const [selectedId, select] = useEditionPreference();
  const active = enabled && Number.isInteger(chapter) && chapter >= 1 && chapter <= 114;
  const catalog = useQuery({
    queryKey: ["quran", "translation-editions"],
    queryFn: ({ signal }) => fetchTranslationEditions(signal),
    enabled: active && (open || !!selectedId),
    staleTime: 60 * 60 * 1000,
    retry: false,
    networkMode: "always",
  });
  const edition = (active && catalog.data?.find((e) => e.id === selectedId)) || null;
  const verses = useQuery({
    queryKey: ["quran", "verse-translations", edition?.id, chapter],
    queryFn: edition
      ? ({ signal }) => fetchVerseTranslations(edition.id, chapter, signal)
      : skipToken,
    staleTime: 60 * 60 * 1000,
    retry: false,
    networkMode: "always",
  });
  const catalogError = catalog.isError
    ? ar
      ? "تعذّر تحميل لغات الترجمة."
      : "Translation languages could not be loaded."
    : null;
  let error: string | null = null;
  if (active && selectedId) {
    if (!edition && catalogError) error = catalogError;
    else if (!edition && catalog.data) {
      error = ar
        ? "لم يعد إصدار الترجمة المحفوظ متاحًا."
        : "Your saved translation edition is no longer available.";
    } else if (verses.isError) {
      error = ar
        ? "تعذّر تحميل ترجمة هذه السورة."
        : "The translation for this surah could not be loaded.";
    }
  }
  const retry = () => {
    if (!active || !selectedId) return;
    if (edition) void verses.refetch();
    else void catalog.refetch();
  };
  return {
    data: edition && verses.data ? verses.data : NO_VERSES,
    loading: active && !!selectedId && (edition ? verses.isLoading : catalog.isLoading),
    error,
    retry,
    edition,
    languageTag: edition ? languageTag(edition.language) : undefined,
    picker: active ? (
      <QuranTranslationPicker
        open={open}
        onOpenChange={setOpen}
        editions={catalog.data ?? NO_EDITIONS}
        selectedId={selectedId}
        onSelect={select}
        loading={catalog.isLoading}
        error={catalogError}
        retry={() => void catalog.refetch()}
      />
    ) : null,
  };
}
