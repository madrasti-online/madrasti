# Educational Assets, Fixed Characters, Games & RTL — Delivery Report

Date: 2026-12-03  
Environment: production `/www/madrasti` on voxbulk.com

## Summary

Implemented the educational asset library, six fixed Arabic characters (Recraft masters approved), Studio menu reorganisation, H5P→Arabic user-facing terminology, generation character selection hooks, native game RTL/CSS polish, and local storage of Fluent + Kenney assets. Existing stories, homework, subscriptions and results preserved.

## Imported educational icons

| Metric | Value |
| --- | --- |
| Fluent catalog entries attempted | 896 |
| Successfully imported (unique by SHA-256) | **832** |
| Skipped duplicates | 63 |
| Failed downloads | 1 |
| Categories populated | **24 / 24** |
| Licence | MIT (Microsoft Fluent Emoji) |
| Storage | `/www/madrasti/apps/api/uploads/study/library/icon/*.svg` |
| Licence notice | `uploads/study/library/licences/FLUENT_EMOJI_MIT.txt` |

Human/person emoji folders were excluded from the catalog.

## Kenney game assets / sounds

| Metric | Value |
| --- | --- |
| Interface Sounds (CC0 mirror) | **100** audio files |
| UI Audio (CC0 mirror) | **51** audio files |
| Total Kenney imports | **151** |
| kenney.nl direct CDN | Blocked (JS challenge HTML) — used verified CC0 GitHub mirrors of the same packs |
| Licence | CC0 1.0 |
| Notice | `uploads/study/library/licences/KENNEY_CC0.txt` |

UI PNG sprite packs from kenney.nl were **not** imported in this pass (CDN blocked); sounds are available locally.

## Fixed characters (الشخصيات الثابتة)

| Character | Age | Status | Master asset | Cost |
| --- | --- | --- | --- | --- |
| عمر | 6 | **approved** | asset 833 | $0.04 |
| ليان | 6 | **approved** | asset 834 | $0.04 |
| آدم | 9 | **approved** | asset 835 | $0.04 |
| مريم | 9 | **approved** | asset 836 | $0.04 |
| يوسف | 13 | **approved** | asset 837 | $0.04 |
| سلمى | 13 | **approved** | asset 838 | $0.04 |

- Estimate before generation: **$0.24** (6 × front masters)
- Actual Recraft spend this session: **$0.24**
- Extra poses/expressions: **not generated yet** — require separate `budget_approved` via `/characters/{id}/generate-poses`
- Consistency claim: **best-effort** via stable `random_seed` + shared prompt identity. Not guaranteed without Recraft reference-image API; noted in API response `consistency_note`.

## Totals in library (production stats)

- Active assets: **989** (832 Fluent + 151 Kenney + 6 Recraft masters)
- Sources: `fluent_emoji`, `kenney`, `recraft`

## Working Studio routes / menus

### الشخصيات والوسائط
- `/study/creation/icons` — مكتبة الأيقونات
- `/study/creation/characters` — الشخصيات الثابتة
- `/study/creation/images` — مكتبة الصور
- `/study/creation/sounds` — مكتبة الأصوات
- `/study/creation/rewards` — المكافآت والمؤثرات

### الألعاب التعليمية
- `/study/creation/games` / `templates` — قوالب الألعاب
- `/study/creation/game-lab` → مختبر الألعاب (`/study/h5p-demo`)
- `/study/creation/import-game` — استيراد لعبة

### الإعدادات المتقدمة
- `/study/creation/h5p-admin` — إدارة مكتبات H5P (technical term kept)

## API endpoints (new)

- `GET/POST /modules/study/assets…` (list, upload, patch, archive, import fluent/kenney, stats)
- `GET/POST /modules/study/characters…` (seed, estimate, generate-masters, approve, generate-poses, profiles-for-generation)

## Generation integration

- Wizard: character mode Arabic options + approved character multi-select
- Worker: injects approved character profiles into DeepSeek plan; appends character descriptions to Recraft prompts; prefers character-based seed
- Does **not** send the full icon library on every request

## Games / RTL / terminology

- Native games already RTL via `.kid-player` / `KidGameCard dir=rtl`; TF large green/red icons retained; reduced-motion respected
- H5P wrap: `direction: rtl; text-align: right` + question CSS hooks
- **H5P iframe internals:** not claimed fully RTL for every content type — needs per-package verification
- User-facing “H5P” renamed to الألعاب التعليمية / مختبر الألعاب / استيراد لعبة / الأنشطة التفاعلية (advanced admin still shows H5P)

## Scoring / homework

- Existing attempt/progress/homework paths unchanged
- Prior IL homework assignment and monitoring remain functional

## Deployment

- API + hub rebuilt/restarted on production
- Migrations: `study_educational_assets`, `study_characters`, `study_asset_usage` via `migrate_lite`
- Feature flags unchanged; school surfaces still entitlement-gated

## Remaining limitations

1. Additional character poses/expressions not generated (cost gate).
2. Cross-story character consistency not re-proven with a new paid multi-image story in this pass.
3. Kenney UI PNG packs not imported (CDN challenge); 151 sounds imported via GitHub CC0 mirrors.
4. KidGameChrome still uses WebAudio beeps; Kenney files are stored but not yet selected as default SFX URLs in the player.
5. Asset picker component exists (`AssetPicker`) — wire deeper into every editor surface as follow-up.
6. Full H5P-in-iframe RTL audit per activity type incomplete.
7. Mobile/tablet visual pass for new menus not separately instrumented beyond responsive CSS already in player.

## Cost-saving behaviour

- Hash-based duplicate prevention on import
- Reuse approved characters instead of inventing new children
- Pose generation blocked until character approved + budget approved
- Approved masters are not silently regenerated
