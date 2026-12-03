# Madrasti — Demo Lessons Visual + Audio Upgrade Report

Date: 2026-12-03  
Environment: production `/www/madrasti` (`madrasti.online`)  
Backup: `/www/madrasti/backups/study_lessons_pre_visual_migrate_20261203-082637.json`

## Scope confirmation

| Action | Done? |
|--------|------|
| New Recraft images | **No** |
| New DeepSeek stories/explanations/questions | **No** |
| New lessons / duplicate lessons | **No** |
| Delete educational content | **No** |
| Visual teaching template wrap (presentation only) | **Yes** |
| DeepInfra audio generation for all lessons | **Not bulk-run** — requires per-sample human approval in lab |
| Student read/record template wiring | **Yes** (`read_record`; L8 pronunciation → read_record) |

## Lessons inspected: 16

| ID | Title | Template(s) applied | Games reused | Preview |
|----|-------|---------------------|--------------|---------|
| 1 | رحلة إلى الحديقة | reading ×2 | true_false | https://madrasti.online/study/lesson/1?preview=1 |
| 2 | مختبر H5P | reading | — | https://madrasti.online/study/lesson/2?preview=1 |
| 3 | الجملة الاسمية: المبتدأ والخبر | nominal, nominal, parsing | TF/MC/fill/matching/assessment | https://madrasti.online/study/lesson/3?preview=1 |
| 4 | رحلة إلى الحديقة (نموذج مرجعي) | reading | story_sequence, hotspot | https://madrasti.online/study/lesson/4?preview=1 |
| 5 | الجملة الاسمية | nominal | TF/MC/fill/assessment | https://madrasti.online/study/lesson/5?preview=1 |
| 6 | إعراب الجملة الاسمية | parsing | parsing | https://madrasti.online/study/lesson/6?preview=1 |
| 7 | الفعل الماضي | morphology | conjugation | https://madrasti.online/study/lesson/7?preview=1 |
| 8 | الفواكه | vocabulary | flashcard, image_match, memory, **read_record** | https://madrasti.online/study/lesson/8?preview=1 |
| 9 | حرف الباء | letter | tracing | https://madrasti.online/study/lesson/9?preview=1 |
| 10 | التاء المربوطة | spelling | dictation (still media-gated) | https://madrasti.online/study/lesson/10?preview=1 |
| 11 | ترتيب الجملة | reading | sentence_order | https://madrasti.online/study/lesson/11?preview=1 |
| 12 | التشبيه | comparison | — | https://madrasti.online/study/lesson/12?preview=1 |
| 13 | في المكتبة | reading | dialogue | https://madrasti.online/study/lesson/13?preview=1 |
| 14 | كيف تنمو النبتة؟ | reading | interactive_video (gated) | https://madrasti.online/study/lesson/14?preview=1 |
| 15 | الكلمات والأضداد | comparison | letter_order, matching, classify | https://madrasti.online/study/lesson/15?preview=1 |
| 16 | قوالب الشرح المرئي | already all 8 templates | — | https://madrasti.online/study/lesson/16?preview=1 |

Migrated: **15** · Skipped (already visual): **1** (L16)

Published L1/L2: migration stored then switched to v2 (same educational text; layout only). JSON backup retained for rollback.

## Images

- All existing covers and page images **reused**.
- No Recraft / no replacement illustrations generated.
- Page images previously synced to lesson covers where fillers existed.

## How sound generation / listen / play works

### Admin path (create reference audio)
1. Open **مختبر النطق والأصوات** → pick a test sample.
2. Keep three texts separate: student display · fully vocalised · TTS input (fix TTS only; never rewrite the lesson text).
3. **تقدير التكلفة** → **توليد الصوت** → confirm spend (DeepInfra Chatterbox, `language_code=ar`).
4. **Listen** in the lab player. Wrong? Fix TTS input → regenerate. Never auto-approve.
5. Human checklist → **اعتماد** for specific categories (stories ≠ letters ≠ grammar).
6. Approved clip lands in **مكتبة الأصوات التعليمية** and can be linked to a lesson page/word.

### Student path (play + record)
1. Lesson **الصوت** / «استمع إلى النطق الصحيح» plays **approved** reference audio only.
2. If you see **يحتاج وسائط عربية معتمدة** → there is **no approved file yet**; nothing to play.
3. «سجّل صوتك» uses the mic → replay student clip → compare → submit to teacher.
4. Deepgram returns **word-match %** only — not articulation / diacritic scores.

### Lesson player
- Header **الصوت** works only when that page/item has a linked `audio_url` / approved clip.
- Cover change now also syncs shared story page images (L1 fixed).

## Audio status

| Item | Status |
|------|--------|
| DeepInfra TTS enabled + connection | OK (prior step) |
| Model | `ResembleAI/chatterbox-multilingual` (~$1/1M chars) |
| Lab dataset A–K | Updated — letter **names** vs sounds; display vs `tts_input`; demo story texts from L1/L4 |
| Auto-approve | **Never** |
| Bulk generate missing lesson audio | **Not executed** — await admin cost approval in lab / batch UI |
| Library clips before task | 3 |
| New clips this task | 0 (no unauthorised paid generation) |

Admin URLs:

- https://madrasti.online/study/creation/pronunciation-lab  
- https://madrasti.online/study/creation/media-completion (اكتمال الدروس + ترحيل القوالب)  
- https://madrasti.online/study/creation/providers  

## Student recording / Deepgram

- Template **اقرأ وسجّل صوتك** (`read_record`) active.
- L8 pronunciation activity converted to `read_record` using existing vocab text only.
- Results labeled **تطابق الكلمات المقروءة** / word match — not articulation scores.
- Teacher review API present (`/reading/attempts/{id}/teacher-review`).

## Remaining gaps (honest)

1. **Lesson audio still missing** for almost all pages until lab generation + human approval.
2. Dictation (L10) and interactive_video (L14) remain media-gated until approved audio/video exist.
3. Phoneme / مخارج / تشكيل / إعراب automated scores remain **inactive** (null provider).
4. L1/L2 published student-facing content now uses v2 visual wrap; rollback = restore backup JSON / set `current_version=1`.
5. Full microphone + Deepgram E2E still requires browser permission + live recording acceptance test by admin.

## Confirmation

- No new images, stories, explanations, or questions were generated.
- Existing games, scoring payloads, and lesson IDs preserved.
- Visual templates applied from existing page text only.
