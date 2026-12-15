import type { RowDataPacket } from "../db.js";
import { queryReadonly } from "../db.js";
import {
  CATEGORY_LABELS_AR,
  CONTENT_ARCHITECTURE,
  LEVELS,
  PREREQUISITES,
  PREFERRED_ACTIVITIES,
  PRODUCT_TRACKS,
  SKILLS,
} from "../data/curriculum.js";

function parseJson(raw: unknown, fallback: unknown) {
  if (raw == null || raw === "") return fallback;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(String(raw));
  } catch {
    return fallback;
  }
}

export async function getLessonCurriculum() {
  const byCategory = await queryReadonly<RowDataPacket[]>(
    `SELECT
       COALESCE(
         JSON_UNQUOTE(JSON_EXTRACT(library_meta_json, '$.category_id')),
         category
       ) AS category_id,
       JSON_UNQUOTE(JSON_EXTRACT(library_meta_json, '$.level_id')) AS level_id,
       COUNT(*) AS lesson_count
     FROM study_lessons
     WHERE external_id LIKE 'MAD-AR-%'
     GROUP BY category_id, level_id
     ORDER BY level_id, category_id`,
  );

  return {
    product_tracks: PRODUCT_TRACKS,
    levels: LEVELS,
    categories: Object.entries(CATEGORY_LABELS_AR).map(([id, label_ar]) => ({
      id,
      label_ar,
    })),
    skills: Object.entries(SKILLS).map(([id, labels]) => ({
      id,
      ...labels,
      prerequisites: PREREQUISITES[id] ?? [],
    })),
    preferred_activity_types: PREFERRED_ACTIVITIES,
    lesson_counts_by_category_level: byCategory.map((r) => ({
      category_id: r.category_id,
      level_id: r.level_id,
      lesson_count: Number(r.lesson_count),
    })),
    content_architecture: CONTENT_ARCHITECTURE,
    notes: [
      "There is no separate MAD-AR 'Tajweed' or 'Tafsir' lesson track — Quran memorisation is a separate product scope.",
      "Canonical page bodies live in study_lesson_versions.content_json → content.pages.",
    ],
  };
}

type LessonRow = RowDataPacket & {
  id: number;
  external_id: string | null;
  slug: string;
  title: string;
  description: string | null;
  status: string;
  current_version: number;
  library_meta_json: string | null;
  tags_json: string | null;
  age_band: string;
  difficulty: string | null;
  category: string;
  cover_url: string | null;
  estimated_minutes: number | null;
};

export async function getLessonDetail(lessonId: string) {
  const raw = lessonId.trim();
  if (!raw) throw new Error("lesson_id is required");

  const isNumeric = /^\d+$/.test(raw);
  const lessons = await queryReadonly<LessonRow[]>(
    isNumeric
      ? `SELECT id, external_id, slug, title, description, status, current_version,
                library_meta_json, tags_json, age_band, difficulty, category, cover_url, estimated_minutes
         FROM study_lessons WHERE id = ? LIMIT 1`
      : `SELECT id, external_id, slug, title, description, status, current_version,
                library_meta_json, tags_json, age_band, difficulty, category, cover_url, estimated_minutes
         FROM study_lessons WHERE external_id = ? OR slug = ? LIMIT 1`,
    isNumeric ? [Number(raw)] : [raw, raw],
  );

  if (!lessons.length) {
    throw new Error(`Lesson not found: ${raw}`);
  }
  const lesson = lessons[0];
  const meta = parseJson(lesson.library_meta_json, {}) as Record<string, unknown>;
  const categoryId =
    (typeof meta.category_id === "string" && meta.category_id) || lesson.category || null;

  const versions = await queryReadonly<RowDataPacket[]>(
    `SELECT version, status, content_json, objectives, change_note, created_at
     FROM study_lesson_versions
     WHERE lesson_id = ? AND version = ?
     LIMIT 1`,
    [lesson.id, lesson.current_version ?? 1],
  );

  const content = parseJson(versions[0]?.content_json, {}) as Record<string, unknown>;
  const pages = Array.isArray(content.pages) ? content.pages : [];
  const flow = Array.isArray(content.flow) ? content.flow : [];

  const activities = await queryReadonly<RowDataPacket[]>(
    `SELECT id, activity_type, title, description, sequence, payload_json, engine, max_score, estimated_minutes
     FROM study_activities
     WHERE lesson_id = ?
     ORDER BY sequence ASC, id ASC`,
    [lesson.id],
  );

  const activitySummaries = activities.map((a) => {
    const payload = parseJson(a.payload_json, {}) as Record<string, unknown>;
    return {
      id: a.id,
      type: a.activity_type,
      title: a.title,
      description: a.description,
      sequence: a.sequence,
      engine: a.engine,
      max_score: a.max_score,
      estimated_minutes: a.estimated_minutes,
      payload_keys: payload && typeof payload === "object" ? Object.keys(payload) : [],
      payload_preview: truncateDeep(payload, 2, 40),
    };
  });

  return {
    id: lesson.id,
    external_id: lesson.external_id,
    slug: lesson.slug,
    title: lesson.title,
    description: lesson.description,
    status: lesson.status,
    age_band: lesson.age_band,
    difficulty: lesson.difficulty,
    cover_url: lesson.cover_url,
    estimated_minutes: lesson.estimated_minutes,
    tags: parseJson(lesson.tags_json, []),
    meta: {
      category_id: categoryId,
      level_id: meta.level_id ?? null,
      category_label_ar: categoryId ? CATEGORY_LABELS_AR[categoryId] ?? null : null,
    },
    version_info: versions[0]
      ? {
          version: versions[0].version,
          status: versions[0].status,
          change_note: versions[0].change_note,
          created_at: versions[0].created_at,
          objectives: versions[0].objectives,
        }
      : null,
    structure: {
      flow,
      page_count: pages.length,
      pages: pages.map((p: unknown) => summarizePage(p)),
      activities: activitySummaries,
      activity_types_present: [...new Set(activitySummaries.map((a) => a.type).filter(Boolean))],
    },
    design_hints: {
      has_audio_scripts: pages.some(
        (p: unknown) =>
          p &&
          typeof p === "object" &&
          ("recording_script_ar" in (p as object) || "audio_script" in (p as object)),
      ),
      has_images: pages.some(
        (p: unknown) => p && typeof p === "object" && Boolean((p as { image_url?: string }).image_url),
      ),
      interactive: activitySummaries.map((a) => a.type),
    },
  };
}

function summarizePage(p: unknown) {
  if (!p || typeof p !== "object") return p;
  const page = p as Record<string, unknown>;
  return {
    id: page.id,
    kind: page.kind,
    template_id: page.template_id,
    title: page.title,
    text_preview: typeof page.text === "string" ? page.text.slice(0, 240) : page.text ?? null,
    image_url: page.image_url ?? null,
    has_recording_script: Boolean(page.recording_script_ar || page.audio_script),
    definition_count: Array.isArray(page.definitions) ? page.definitions.length : 0,
  };
}

function truncateDeep(value: unknown, depth: number, maxKeys: number): unknown {
  if (depth <= 0) return typeof value === "string" ? value.slice(0, 120) : "[…]";
  if (Array.isArray(value)) {
    return value.slice(0, 8).map((v) => truncateDeep(v, depth - 1, maxKeys));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    let i = 0;
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (i++ >= maxKeys) {
        out["…"] = "truncated";
        break;
      }
      out[k] = truncateDeep(v, depth - 1, maxKeys);
    }
    return out;
  }
  if (typeof value === "string" && value.length > 200) return value.slice(0, 200) + "…";
  return value;
}
