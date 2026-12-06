# Quran Module — Phase 2 Status

Branch / worktree: `feat/quran-learning-memorisation`

## Scope delivered

- Content Sync materialises `quran_core:1` into local tables: `quran_chapters`, `quran_verses`, `quran_words`
- Admin **Quran Library** browses synced Surahs and shows library counts
- Admin **Reciters** (from Phase 1) still gates sync-memorisation on 100%/114 word timing
- Shared **QuranPlayer** preview: local Uthmani words + live chapter audio/segments with word highlight when sync-ready

## How to verify on live

1. Confirm Settings shows integration **healthy**.
2. Learning → Quran → **Quran Library** → **Sync Content** (long; downloads full core snapshot).
3. Confirm chapters ≈ 114, verses ≈ 6236, words ≈ 80k+.
4. Enable a listening / sync-ready reciter on **Reciters** (run coverage audit if needed).
5. Open player for Surah 1 and confirm audio + word highlight when sync-enabled.

## Next

Phase 3: school/teacher Quran surfaces, entitlement, homework ayah selection.
