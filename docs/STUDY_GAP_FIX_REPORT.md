# Study gap-fix report (post d8accef)

Date: 2026-12-03  
Paid generation: **still OFF**  
School/student surfaces: **still OFF**

## Evidence collected on production

### Flags / keys / backup
- `STUDY_MODULE_ENABLED=true`
- `STUDY_PAID_GENERATION_ENABLED=false`
- `STUDY_SCHOOL_SURFACES_ENABLED=false`
- `STUDY_TEST_ACCOUNT_EMAILS=admin@madrasti.online`
- `STUDY_GENERATION_BUDGET_USD=0`
- DeepSeek + Recraft keys present in `.env.study.local` (kept)
- Backup present: `/www/madrasti/backups/madrasti-20261203-041050.sql.gz`

### Providers (no paid lesson generation)
- DeepSeek `/models` → **ok**, models `deepseek-flash`, `deepseek-v4-pro`
- Recraft `/styles` → **ok** (200)
- DeepSeek `/embeddings` → **404** (no embedding API; confirmed)

### Embeddings (MariaDB BLOB + cosine)
- Backend live: `fastembed:sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`
- `degraded: false`
- Near paraphrase similarity **0.9319**, unrelated **0.0185** (dim 384)
- N-gram remains emergency fallback only

### Access guards
- Studio access requires **explicit allowlist email** (platform_admin alone is not enough)
- Unauthenticated `/modules/study/status` → **401**
- Unauthenticated job enqueue → **401**
- Allowlist currently: `admin@madrasti.online`

### Generation worker
- Placeholder path **removed**
- Real pipeline implemented: plan → content → activities → images → validate/persist
- Includes JSON schema validation, retries, usage ledger, budget enforcement, Recraft download-to-disk
- With paid flag false, queued jobs still fail closed with `Paid generation disabled` (no fake success)

### H5P packages (bundled libraries)
HTTP 200 for package + content + main library.json:
| Sample | Main library | h5p/content/library |
|--------|--------------|---------------------|
| sample-true-false | H5P.TrueFalse | 200/200/200 |
| sample-blanks | H5P.Blanks | 200/200/200 |
| sample-drag-text | H5P.DragText | 200/200/200 |
| sample-matching | H5P.DragText (word matching) | 200/200/200 |

Auth studio player: `/study/h5p-demo` (allowlisted)  
Public lab route `/h5p/lab` is in repo; production rebuild for that route was **not** applied after an approval skip.

### Regression
- `https://madrasti.online/` → 200
- `/study/creation` → 200 (auth wall)
- API/hub/worker services active after deploy

## Remaining limitations (not marked complete)
1. **Paid generation not run end-to-end** — intentionally disabled; no live DeepSeek lesson / Recraft image spend executed.
2. **Budget is $0** — even if paid flag flipped without budget, worker refuses spend.
3. **Matching sample** uses DragText word-matching, not ImagePair (no image assets bundled).
4. **No dedicated H5P.DragQuestion image dropzones sample** yet (DragText covers drag-drop words).
5. **Interactive xAPI save proof** needs allowlisted login at `/study/h5p-demo` (or deploy `/h5p/lab`).
6. **Nitro static late-copy** does not serve newly added public files without rebuild.
7. **Mobile study player** still follow-up only.
8. Old content-index rows may still hold n-gram vectors until re-indexed under the new model.
