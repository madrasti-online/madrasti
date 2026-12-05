# Response to rejected repair export

## Acceptance of findings

The first repaired export is **rejected correctly**. Independent comparison findings were accurate:

| Finding | Cause |
|---|---|
| 157 modified / only 14 activities changed | Repair mostly re-ran the same corrupt `split_explanation` path and only swapped templates |
| No version increments | Export did not bump `current_version` |
| No linguistic/educational approvals | Intentional (must stay false) — first run also failed to record that clearly |
| Critical errors in 1, 24, 69, 127, 148 | Comma-splitting destroyed punctuation and fragmented explanations |

## Root cause (verified on the five critical lessons)

1. **Lesson 24** — `الحروف ا، د، ذ، ر، ز، و…` was split on `،` into `الحروف ا` + fragments.
2. **Lesson 69** — splitter invented `. مثل:` instead of keeping `بصيغة مثل:`.
3. **Lesson 148** — `الفاصلة (،)` became `الفاصلة (\n)` (comma eaten as separator).
4. **Lesson 127** — full writing rule collapsed into `ثُمَّ:` fragment lines.
5. **Lesson 1** — story pieces lived in definition labels; “repair” only appended a final `.`.

**Validation was insufficient** because it did not fail lessons whose rendered body no longer preserved source punctuation/meaning.

## Fixes in this revision

1. `student_text.py` rewritten: authored explanation/passage is canonical; no unsafe comma splits; parentheses protected; no false period before `مثل:`.
2. `content_quality.py`: new critical codes `destroyed_arabic_comma`, `false_period_before_mathal`, `fragmented_explanation_line`, `source_body_corrupted`, `fragment_label_as_definition`.
3. Deep repair rebuilds **pages + activities** from source; increments `current_version` in export meta; never sets approvals.
4. Literature may use `explanation_ar` as body when `passage_ar` is empty.

## Critical lessons after deep repair

| ID | After text (excerpt) | Blocking |
|---|---|---|
| 1 | Full reconstructed story with line breaks | 0 |
| 24 | `الحروف ا، د، ذ، ر، ز، و لا تتصل…` | 0 |
| 69 | `…بصيغة مثل: كَتَبَ، ذَهَبَ، لَعِبَ.` | 0 |
| 127 | `عند وصف مكان نبدأ باسمه وموقعه، ثم…` | 0 |
| 148 | `…والفاصلة (،) تفصل…` | 0 |

## Deep repair metrics (regenerated export)

| Metric | Value |
|---|---|
| Changed | 164 |
| Activities rebuilt | 150 |
| Versions incremented (in export) | 164 |
| Pipeline OK | 150 |
| Pipeline failed | 0 |
| Pipeline none (legacy, no MAD-AR source) | 16 |
| Still blocking | 2 (legacy demos #2 H5P lab, #5 missing correct answer / published without approvals) |
| Critical lessons 1/24/69/127/148 blocking | **0** |
| Linguistic/educational auto-approvals | **0** |

## Artifacts

- `content/exports/madrasti_lessons_repaired.json` (regenerated)
- `content/exports/repair_report_2026-12-04.json`
- Tests: `scripts/test_critical_lesson_repairs.py` (6/6), `scripts/test_content_quality_regression.py` (6/6)

Still **not published**, **not deployed**, **approvals remain false**.
