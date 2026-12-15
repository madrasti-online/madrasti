import "dotenv/config";
import { queryReadonly } from "../dist/db.js";

const envs = await queryReadonly(
  "SELECT environment, COUNT(*) c FROM quran_chapters GROUP BY environment",
);
console.log("quran envs", envs);

const total = await queryReadonly("SELECT COUNT(*) c FROM quran_chapters");
console.log("quran total", total);

const lessons = await queryReadonly(
  `SELECT
     COALESCE(JSON_UNQUOTE(JSON_EXTRACT(library_meta_json, '$.category_id')), category) AS category_id,
     JSON_UNQUOTE(JSON_EXTRACT(library_meta_json, '$.level_id')) AS level_id,
     COUNT(*) AS lesson_count
   FROM study_lessons
   WHERE external_id LIKE 'MAD-AR-%'
   GROUP BY category_id, level_id
   ORDER BY lesson_count DESC
   LIMIT 20`,
);
console.log("lesson groups", lessons);

const mad = await queryReadonly(
  "SELECT COUNT(*) c FROM study_lessons WHERE external_id LIKE 'MAD-AR-%'",
);
console.log("mad-ar total", mad);
