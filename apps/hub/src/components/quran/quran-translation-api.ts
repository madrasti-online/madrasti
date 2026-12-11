import { z } from "zod";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

const editionSchema = z.object({
  id: z.union([z.string().min(1), z.number().int()]).transform(String),
  language: z.string().trim().min(1),
  name: z.string().trim().min(1),
});
const catalogSchema = z.object({ editions: z.array(editionSchema) });
const chapterSchema = z.object({ verses: z.record(z.string()) });

export type TranslationEdition = z.infer<typeof editionSchema>;

// Same base and access token as quranApi; no provider credentials or third-party calls in the browser.
async function get(path: string, signal: AbortSignal): Promise<unknown> {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE}/modules/quran/translations${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal,
  });
  if (!response.ok) throw new Error(`Quran translation API: HTTP ${response.status}`);
  return response.json();
}

export async function fetchTranslationEditions(signal: AbortSignal) {
  return catalogSchema.parse(await get("", signal)).editions;
}

export async function fetchVerseTranslations(
  edition: string,
  chapter: number,
  signal: AbortSignal,
) {
  const { verses } = chapterSchema.parse(
    await get(`/${encodeURIComponent(edition)}/chapters/${chapter}`, signal),
  );
  const data: Record<string, string> = {};
  for (const [key, text] of Object.entries(verses)) {
    if (!key.startsWith(`${chapter}:`) || !/^\d+:[1-9]\d*$/.test(key)) {
      throw new Error("Invalid verse key in chapter translation");
    }
    if (text.trim()) data[key] = text;
  }
  if (!Object.keys(data).length) throw new Error("No translated verses in this chapter");
  return data;
}
