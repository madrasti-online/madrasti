import skillLetters from "@/assets/self-study/skill-letters.jpg";
import skillVowels from "@/assets/self-study/skill-vowels.jpg";
import skillReading from "@/assets/self-study/skill-reading.jpg";
import skillVocabulary from "@/assets/self-study/skill-vocabulary.jpg";
import skillGrammar from "@/assets/self-study/skill-grammar.jpg";
import skillWriting from "@/assets/self-study/skill-writing.jpg";

export const SS_TEAL = "#11818F";
export const SS_GOLD = "#E5B445";
export const SS_INK = "#1A353F";
export const SS_MIST = "#F4FBFC";

const THEMES: Record<string, { img: string; label_en: string; label_ar: string }> = {
  letters: { img: skillLetters, label_en: "Letter recognition", label_ar: "تمييز الحروف" },
  letter_sounds: { img: skillLetters, label_en: "Letters and sounds", label_ar: "الحروف والأصوات" },
  vowels: { img: skillVowels, label_en: "Short vowels", label_ar: "الحركات" },
  word_decoding: { img: skillLetters, label_en: "Word reading", label_ar: "قراءة الكلمات" },
  vocabulary: { img: skillVocabulary, label_en: "Vocabulary", label_ar: "المفردات" },
  reading: { img: skillReading, label_en: "Reading", label_ar: "القراءة" },
  reading_comprehension: { img: skillReading, label_en: "Reading comprehension", label_ar: "فهم المقروء" },
  grammar: { img: skillGrammar, label_en: "Grammar", label_ar: "النحو" },
  morphology: { img: skillGrammar, label_en: "Word forms", label_ar: "الصرف" },
  syntax: { img: skillGrammar, label_en: "Sentence structure", label_ar: "تركيب الجملة" },
  writing: { img: skillWriting, label_en: "Writing", label_ar: "الكتابة" },
  spelling: { img: skillWriting, label_en: "Spelling", label_ar: "الإملاء" },
  listening: { img: skillReading, label_en: "Listening", label_ar: "الاستماع" },
};

export function skillTheme(skill?: string | null) {
  if (skill && THEMES[skill]) return THEMES[skill];
  return { img: skillReading, label_en: "Arabic skills", label_ar: "مهارات العربية" };
}

/** Human label for skill codes like word_decoding → "Word reading". */
export function skillLabel(skill?: string | null, isAr = false): string {
  if (!skill) return isAr ? "مهارة" : "Skill";
  const theme = THEMES[skill];
  if (theme) return isAr ? theme.label_ar : theme.label_en;
  return skill
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
