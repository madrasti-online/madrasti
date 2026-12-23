import type { TeachingCatalogOption } from "@/lib/api";

const HIDDEN = new Set(["other", "others"]);

export function discoveryOptions(rows: TeachingCatalogOption[] | undefined): TeachingCatalogOption[] {
  return (rows || []).filter((row) => row.is_active !== false && !HIDDEN.has((row.code || "").toLowerCase()));
}

export function catalogLabel(row: Pick<TeachingCatalogOption, "label" | "label_ar">, lang: string): string {
  if (lang === "ar" && (row.label_ar || "").trim()) return row.label_ar!.trim();
  return row.label;
}

export function teachingLabel(
  row: { label: string; label_ar?: string | null },
  uiLang: string,
  displayLang?: string | null,
): string {
  const useAr = uiLang === "ar" || displayLang === "ar";
  if (useAr && (row.label_ar || "").trim()) return row.label_ar!.trim();
  return row.label;
}

export function readSearchParam(name: string): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get(name)?.trim() || "";
}

export function subjectQuery(row: TeachingCatalogOption): string {
  return row.code || row.label;
}
