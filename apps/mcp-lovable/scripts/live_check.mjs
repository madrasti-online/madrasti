import { config } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { getQuranStructure } from "../dist/tools/quran.js";
import { getLessonCurriculum, getLessonDetail } from "../dist/tools/lessons.js";
import { getDesignSystem } from "../dist/tools/design.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
config({ path: resolve(root, "mcp-lovable.env") });
config({ path: resolve(root, ".env") });

const d = getDesignSystem();
const q = await getQuranStructure();
const c = await getLessonCurriculum();
console.log("design_brand", d.colors.mobile_light.brand);
console.log("surah_count", q.surah_count);
console.log("lesson_groups", c.lesson_counts_by_category_level.length);
const first = c.lesson_counts_by_category_level[0];
console.log("sample_group", first);
const rows = c.lesson_counts_by_category_level;
console.log("mad_ar_lessons_sum", rows.reduce((n, r) => n + Number(r.lesson_count || 0), 0));
try {
  const lesson = await getLessonDetail("MAD-AR-0001");
  console.log("lesson", lesson.external_id, "pages", lesson.structure.page_count, "acts", lesson.structure.activities.length);
} catch (e) {
  console.log("lesson_err", e instanceof Error ? e.message : e);
}
