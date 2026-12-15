import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getDatabaseSchema, getSampleData } from "./tools/database.js";
import { getAyahSample, getQuranStructure } from "./tools/quran.js";
import { getLessonCurriculum, getLessonDetail } from "./tools/lessons.js";
import { getDesignSystem, getMobileAppModels } from "./tools/design.js";

function jsonText(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorText(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ error: message }, null, 2) }],
    isError: true as const,
  };
}

/** Fresh server instance per SSE/HTTP session (required for multi-client). */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: "madrasti-lovable",
      version: "1.0.0",
    },
    {
      instructions:
        "Read-only Madrasti design & data MCP for Lovable. Use get_design_system first for UI work, get_lesson_curriculum / get_lesson_detail for Arabic Self Study, get_quran_structure / get_ayah_sample for Quran UI. Never invent tafsir or mutate data.",
    },
  );

  server.tool(
    "get_database_schema",
    "Return all MySQL table names, column definitions, data types, primary keys, and foreign key relationships (read-only).",
    {},
    async () => {
      try {
        return jsonText(await getDatabaseSchema());
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_sample_data",
    "Return sanitized sample rows for a table so an agent understands real shapes. Default limit 5, max 20. Auth/billing tables are blocked.",
    {
      table_name: z.string().describe("Exact MySQL table name"),
      limit: z.number().int().min(1).max(20).optional().describe("Row limit (default 5, max 20)"),
    },
    async ({ table_name, limit }) => {
      try {
        return jsonText(await getSampleData(table_name, limit ?? 5));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_quran_structure",
    "Return Surah listings (number, Arabic name, transliteration, English name, ayah count, revelation type) plus enabled reciters and audio URL patterns.",
    {},
    async () => {
      try {
        return jsonText(await getQuranStructure());
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_ayah_sample",
    "Return sample ayahs for a surah (Arabic Uthmani text). Translations/tafsir are not stored locally — response documents API patterns and notes that tafsir is unavailable.",
    {
      surah_number: z.number().int().min(1).max(114),
      start_ayah: z.number().int().min(1).optional(),
      count: z.number().int().min(1).max(20).optional(),
    },
    async ({ surah_number, start_ayah, count }) => {
      try {
        return jsonText(await getAyahSample(surah_number, start_ayah ?? 1, count ?? 5));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_lesson_curriculum",
    "Return product tracks (Arabic Self Study / Quran Self Study), L1–L6 levels, skills with prerequisites, category labels, preferred activity types, and MAD-AR lesson counts.",
    {},
    async () => {
      try {
        return jsonText(await getLessonCurriculum());
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_lesson_detail",
    "Return one lesson structure: flow, page summaries, activities (quizzes/flashcards/etc). Pass numeric id or MAD-AR-xxxx external_id.",
    {
      lesson_id: z.string().describe("Numeric study_lessons.id or MAD-AR-xxxx / slug"),
    },
    async ({ lesson_id }) => {
      try {
        return jsonText(await getLessonDetail(lesson_id));
      } catch (err) {
        return errorText(err);
      }
    },
  );

  server.tool(
    "get_mobile_app_models",
    "Return schemas/contracts for progress, daily goals, streaks, Quran bookmarks, audio playback state, and quiz completion (for UI mockups).",
    {},
    async () => jsonText(getMobileAppModels()),
  );

  server.tool(
    "get_design_system",
    "Return Madrasti design tokens: light/dark palette, typography (Arabic + English), component radii/shadows, nav/audio player patterns, icons, and asset hints.",
    {},
    async () => jsonText(getDesignSystem()),
  );

  return server;
}
