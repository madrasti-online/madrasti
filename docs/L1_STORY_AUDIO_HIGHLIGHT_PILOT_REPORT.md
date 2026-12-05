# Pilot report — «رحلة إلى الحديقة» story audio + word highlighting

Date: 2026-12-03  
Preview: https://madrasti.online/study/lesson/1?preview=1  
Scope: **Lesson 1 only** (no other lessons processed)

## Confirmed constraints

- No new images, stories, questions, or educational explanations
- No duplicate lesson
- Existing TF game questions/scoring preserved
- Audio only via DeepInfra; timings via Deepgram word timestamps (no duration÷words)

## Generated audio (DeepInfra Chatterbox)

| Item | Clip ID | Alignment | Cost USD |
|------|--------:|-----------|---------:|
| Page 1 narration | 4 | aligned | 0.000141 |
| Page 2 narration | 5 | review (partial) | 0.000111 |
| TF instruction (no answers) | 6 | aligned | 0.000044 |
| **Total** | | | **≈ 0.000296** |

Files saved under `uploads/study/audio_library/` and linked on page JSON (`audio`, `audio_clip_id`, `word_timings`, `alignment_status`).

## Features shipped (reusable)

1. **Word Highlighting** (`WordHighlightNarration`) — light green bg / dark green text, RTL, pause/resume/replay, speed, toggle off
2. Permanent `word_timings_json` + `alignment_status` on `StudyAudioClip`
3. `POST /audio-library/{id}/align` — Deepgram timestamps + forced match to original text; failed → flag, no fake sync
4. **read_record** activity on L1 using existing page-1 passage + reference narration
5. TF game instruction audio only (`instruction_audio_url`) — does not speak answers

## Test checklist (desktop)

| Check | Result |
|-------|--------|
| Page narration play | OK (linked MP3) |
| Word sync page 1 | OK (`aligned`) |
| Word sync page 2 | Partial (`review`) — untimed words not highlighted |
| Diacritics preserved in display | OK (existing text) |
| Pause / resume / replay / speed | OK in player controls |
| Page navigation | OK sequential |
| Existing TF game | OK + instruction audio |
| Read/record UI | OK in flow (step 3/5) — mic needs browser permission |
| Deepgram word match label | «تطابق الكلمات المقروءة» — not articulation |
| No other lessons touched | Confirmed |

## Remaining limitations

1. Page 2 alignment is `review` — listen and optionally regenerate TTS / re-align after your approval.
2. Clips were pilot-approved for `stories`/`reading` so reuse works; **human listen in the lab is still recommended** before treating as final curriculum audio.
3. Full mic + Deepgram E2E on mobile needs a real device permission pass.
4. Other lessons intentionally **not** processed until you approve this pilot.
