import "dotenv/config";
import { getLessonCurriculum, getLessonDetail } from "../dist/tools/lessons.js";
import { getAyahSample, getQuranStructure } from "../dist/tools/quran.js";
import { getDatabaseSchema, getSampleData } from "../dist/tools/database.js";
import { queryReadonly } from "../dist/db.js";

const c = await getLessonCurriculum();
console.log("curriculum ok", c.lesson_counts_by_category_level.length, "groups");

const q = await getQuranStructure();
console.log("quran ok", q.surah_count, q.surahs[0]?.name_arabic);

const a = await getAyahSample(1, 1, 2);
console.log("ayah", a.ayahs[0]?.verse_key, String(a.ayahs[0]?.arabic_uthmani || "").slice(0, 40));

const rows = await queryReadonly(
  "SELECT external_id FROM study_lessons WHERE external_id LIKE 'MAD-AR-%' LIMIT 1",
);
const eid = rows[0]?.external_id;
console.log("sample lesson id", eid);
if (eid) {
  const d = await getLessonDetail(String(eid));
  console.log("lesson detail", d.external_id, "pages", d.structure.page_count, "acts", d.structure.activities.length);
}

const schema = await getDatabaseSchema();
console.log("schema tables", schema.table_count);

const sample = await getSampleData("quran_chapters", 2);
console.log("sample chapters", sample.row_count);

console.log("SMOKE_OK");
process.exit(0);
