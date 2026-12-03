# Madrasti — DeepInfra Arabic TTS + Pronunciation Lab — Implementation Report

Date: 2026-12-03  
Environment: production `/www/madrasti` (`madrasti.online`)

## Working administration URLs

| Section | URL |
|--------|-----|
| إعدادات الذكاء الاصطناعي (DeepInfra) | https://madrasti.online/study/creation/providers |
| مختبر النطق والأصوات | https://madrasti.online/study/creation/pronunciation-lab |
| مراجعة واعتماد الأصوات | https://madrasti.online/study/creation/audio-review |
| مكتبة الأصوات التعليمية | https://madrasti.online/study/creation/sounds |
| الاستخدام والتكاليف | https://madrasti.online/study/creation/costs |
| محرر الدروس (نشاط اقرأ وسجّل) | https://madrasti.online/study/creation/editor |

## Verified DeepInfra model and pricing

| Item | Value |
|------|--------|
| Model | `ResembleAI/chatterbox-multilingual` |
| Arabic | Listed among 23 languages (official DeepInfra model page) |
| Pricing | **$1.00 / 1M characters** (DeepInfra public listing) |
| Default language setting | `ar` (`language_id` preferred; `language_code` also sent for compatibility) |
| Output formats | mp3, opus, flac, wav, pcm |
| Documented params used | `text`, `language_id`, `output_format`, `exaggeration`, `cfg`, `temperature`, `seed`, `top_p`, `repetition_penalty` |
| **Not supported** | Dedicated `speech_speed` parameter (not invented) |
| Admin model switch | TTS model string is configurable in provider settings without code changes |

Sources: https://deepinfra.com/resembleAI/chatterbox-multilingual · https://deepinfra.com/docs

## Supported model parameters (as implemented)

- Sent only when set / configured: exaggeration, cfg, temperature, seed, top_p, repetition_penalty, optional voice reference if administrator supplies a supported value.
- Cost guard: per-request max (`STUDY_DEEPINFRA_MAX_COST_USD`, default 0.05), daily/monthly limit fields, paid-generation flag, explicit spend confirmation before generate.
- TTS remains **disabled by default** on production (`STUDY_DEEPINFRA_TTS_ENABLED=false`) until the admin enables it and configures an API key.

## Pronunciation test dataset (no bulk paid generation)

- Categories A–K seeded as data only (228 items).
- Generation requires admin selection + cost estimate + explicit confirmation.
- No automatic approval of generated audio.
- Model/sample approval is **per educational category** (قصص / قراءة / مفردات / حروف / نحو / صرف / إملاء / محادثة).

## Student template: اقرأ وسجّل صوتك

- Activity type: `read_record` (also maps legacy `pronunciation` renderer path).
- Uses approved library reference audio when linked in payload (`reference_audio_url`).
- Student: listen → record → replay → compare → submit.
- Deepgram Arabic STT → **تطابق الكلمات المقروءة** only (green / orange / grey).
- Does **not** claim articulation, diacritics, or iʿrāb accuracy.
- Teacher review endpoint stores separate `teacher_pronunciation_review` on the attempt.
- Future phoneme assessment interface present but inactive (`NullPronunciationAssessmentProvider`).

## Deepgram

- Reused existing integration; Nova-3 + `language=ar` for STT.
- Word timestamps / confidence surfaced when API returns them.
- Empty / failed transcription is **not** counted as a successful attempt.
- Confidence is **not** treated as pronunciation accuracy.

## Actual API test results (this deploy)

| Check | Result |
|-------|--------|
| Code deploy + migrate_lite | OK |
| Hub build | OK |
| Services `madrasti-api` / `hub` / `study-worker` | active |
| `/study/creation/pronunciation-lab` | HTTP 200 |
| `/study/creation/providers` | HTTP 200 |
| Dataset load | 11 categories, 228 items |
| Audio routes import | OK |
| Pronunciation assessment provider | inactive (null) |
| Live DeepInfra TTS generate | **Not run in this deploy** — TTS disabled and no spend without admin key + confirmation |
| Live Deepgram student recording | **Requires browser mic + keys** — workflow implemented; run during acceptance with real mic |

## Remaining limitations (honest)

1. **No paid bulk TTS** for all lessons until models are approved per category and budget enabled.
2. **Articulation / تشكيل / إعراب** are **not** auto-validated; teacher review or a future validated provider is required.
3. Chatterbox has **no documented speech_speed** control.
4. Deepgram word-match uses careful Arabic normalisation and therefore **cannot certify grammatical endings** from an undiacritised transcript.
5. Student recordings stay behind existing auth/access controls; retention/deletion policies reuse existing study attempt storage (configure retention separately if school policy requires shorter retention).
6. Human reference upload replaces generated clips via library versioning fields; full UI for every lesson-template audio picker can be extended further inside the editor as lessons adopt `read_record`.

## Acceptance mapping (summary)

Implemented and deployable: DeepInfra settings, lab UI, dataset A–K, human eval form, category approval, audio library model, reuse-before-generate, student read/record UI, Deepgram word match labeling, teacher review API, spending gates, RTL UI, sequential player compatibility, inactive future assessment interface.

Requires admin live keys + mic for: connection test with real DeepInfra account, sample generation costs, Deepgram transcription samples, mobile permission UX verification.
