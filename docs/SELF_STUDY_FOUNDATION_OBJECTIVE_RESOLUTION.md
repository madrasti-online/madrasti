# Foundation objective resolution (Final Acceptance)

Audit date: 2026-04-05 (Self Study scope only). No lesson body edits.

## Findings

| Objective | Prior status | Library lesson | Prior map skill | Resolution |
|---|---|---|---|---|
| OBJ-VOW-SHORT-F1 | missing | MAD-AR-0004 «الحركات القصيرة» (lesson 20) | letters / letter_sounds | Remap skill → `vowels` (fixture) |
| OBJ-VOW-BLEND-F2 | missing | MAD-AR-0004 (same lesson) | letters / letter_sounds | Covered by same remap — activities require بَ/بِ/بُ selection |
| OBJ-DEC-WORD-F2 | missing | MAD-AR-0007 «تركيب كلمات من الحروف» (lesson 23) | letters / letter_sounds | Remap skill → `word_decoding` (fixture) |

## Educational rationale

- MAD-AR-0004 page text: «نقرأ الحرف مع حركته القصيرة»; activities include mark identification and open/closed/kasra letter forms. That is both short-vowel recognition and letter+vowel blending.
- MAD-AR-0007 has five `letter_order` activities that assemble familiar words — word decoding practice.

## Content still missing

None for these three objectives after remapping. No automatic content generation performed.

## Apply

```http
POST /self-study/admin/skill-map/repair-foundation-objectives?dry_run=false
```

Or: `foundation_mapping_repair.apply_foundation_mapping_repairs(...)`.
