/** Static curriculum framework mirrored from apps/api self_study modules. */

export const LEVELS = {
  L1: { band: "foundation_1", en: "Foundation 1", ar: "تأسيس ١" },
  L2: { band: "foundation_2", en: "Foundation 2", ar: "تأسيس ٢" },
  L3: { band: "beginner_1", en: "Beginner 1", ar: "مبتدئ ١" },
  L4: { band: "beginner_2", en: "Beginner 2", ar: "مبتدئ ٢" },
  L5: { band: "intermediate_1", en: "Intermediate 1", ar: "متوسط ١" },
  L6: { band: "intermediate_2", en: "Intermediate 2", ar: "متوسط ٢" },
} as const;

export const CATEGORY_LABELS_AR: Record<string, string> = {
  letters: "الحروف والتأسيس",
  grammar: "النحو والإعراب",
  morphology: "الصرف والتصريف",
  spelling: "الإملاء والكتابة الصحيحة",
  reading: "القراءة وفهم المقروء",
  stories: "القصص وتحليل النصوص",
  vocabulary: "المفردات والمعاني",
  syntax: "التراكيب وبناء الجمل",
  writing: "التعبير الكتابي",
  rhetoric: "البلاغة والأساليب",
  literature: "الأدب والشعر والعروض",
  listening: "الاستماع والنطق والمحادثة",
  assessment: "المراجعة والتقييم",
};

export const SKILLS: Record<string, { en: string; ar: string }> = {
  letters: { en: "Letter recognition", ar: "تمييز الحروف" },
  letter_sounds: { en: "Letters and sounds", ar: "الحروف والأصوات" },
  vowels: { en: "Vowel marks (tashkeel)", ar: "الحركات والتشكيل" },
  word_decoding: { en: "Word formation / decoding", ar: "تكوين وقراءة الكلمات" },
  vocabulary: { en: "Vocabulary", ar: "المفردات" },
  reading: { en: "Reading", ar: "القراءة" },
  reading_comprehension: { en: "Reading comprehension", ar: "فهم المقروء" },
  spelling: { en: "Spelling", ar: "الإملاء" },
  writing: { en: "Writing", ar: "الكتابة" },
  listening: { en: "Listening", ar: "الاستماع" },
  grammar: { en: "Grammar", ar: "النحو" },
  morphology: { en: "Morphology", ar: "الصرف" },
  syntax: { en: "Sentence construction", ar: "بناء الجمل" },
  rhetoric: { en: "Rhetoric", ar: "البلاغة" },
  literature: { en: "Literature", ar: "الأدب" },
  assessment: { en: "Review & assessment", ar: "المراجعة والتقييم" },
};

export const PREREQUISITES: Record<string, string[]> = {
  letter_sounds: ["letters"],
  vowels: ["letters"],
  word_decoding: ["letters", "vowels"],
  vocabulary: ["word_decoding"],
  reading: ["word_decoding", "vocabulary"],
  reading_comprehension: ["reading"],
  spelling: ["letters", "vowels", "word_decoding"],
  writing: ["spelling", "vocabulary"],
  listening: ["vowels"],
  grammar: ["reading", "vocabulary"],
  morphology: ["vocabulary", "word_decoding"],
  syntax: ["grammar", "reading"],
  rhetoric: ["syntax", "reading_comprehension"],
  literature: ["reading_comprehension"],
  assessment: [],
};

export const PRODUCT_TRACKS = [
  {
    id: "arabic_self_study",
    name_en: "Arabic Self Study",
    name_ar: "الدراسة الذاتية للعربية",
    description:
      "MAD-AR lesson library (external_id MAD-AR-*). Categories: letters, grammar, morphology, spelling, reading, stories, vocabulary, syntax, writing, rhetoric, literature, listening, assessment. Levels L1–L6.",
    product_scope: "arabic",
  },
  {
    id: "quran_self_study",
    name_en: "Quran Self Study",
    name_ar: "الدراسة الذاتية للقرآن",
    description:
      "Personal memorisation programmes (surah / juz / juz_amma / full), daily sessions, ayah mastery SRS streaks. Not a MAD-AR lesson track. No AI Tajweed scoring.",
    product_scope: "quran",
  },
  {
    id: "complete",
    name_en: "Complete plan",
    name_ar: "الخطة الكاملة",
    description: "Product scope combining Arabic Self Study + Quran Self Study.",
    product_scope: "complete",
  },
] as const;

export const PREFERRED_ACTIVITIES = [
  "flashcard",
  "multiple_choice",
  "true_false",
  "fill_blank",
  "matching",
  "memory",
  "read_record",
  "tracing",
  "letter_order",
  "classify",
  "parsing",
  "dictation",
  "story_order",
  "sentence_order",
  "conjugation",
  "assessment",
  "teacher_review",
] as const;

export const CONTENT_ARCHITECTURE = {
  canonical_pages: "study_lesson_versions.content_json → content.pages (never edit lesson.pages independently)",
  flow: "content.flow entries: cover | page:{id} | activity:{id} | results",
  library_id: "study_lessons.external_id like MAD-AR-0001",
  library_meta: "library_meta_json.category_id + level_id (L1–L6)",
  approvals: "linguistic_approved + educational_approved required before publish",
  reference: "docs/EDUCATIONAL_CONTENT_ARCHITECTURE_BASELINE.md",
};
