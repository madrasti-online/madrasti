# Quran Module — Phase 1 Status

Branch / worktree: `feat/quran-learning-memorisation` at `C:\Madrasti-quran`  
Arabic-library WIP on `feat/arabic-library-run-01` was not modified.

## Completed in Phase 1

- Central Admin → Learning → **Quran** (tabs: Overview, Quran Library, Reciters, Memorisation, Settings, Monitoring)
- Dedicated credential encryption key `QURAN_QF_CREDENTIALS_KEY` (Fernet) — **not** derived from `jwt_secret`
- Server-side Quran Foundation OAuth client_credentials + Content API client (token cache, 401 retry, 429 backoff, timeouts, redaction)
- Live diagnostics suite (real HTTP; no mocks)
- Reciter discovery + resumable 114-Surah coverage audit (100% word-timing gate for sync memorisation)
- Content Sync bootstrap checkpoint (`quran_core:1`) — full library materialisation is Phase 2
- Enable gates: integration/schools cannot enable until Production diagnostics report `healthy`
- No paid Quran subscription flags — enable/disable only
- Smoke tests: `apps/api/scripts/test_quran_phase1_smoke.py`

## Live verification — PENDING

Credentials have **not** been entered in this environment yet.

| Item | Status |
|---|---|
| API diagnostics | **Not tested** (awaiting Production Client ID/Secret via Settings) |
| Reciter timing coverage (Alafasy / Muaiqly / Minshawi Murattal) | **Not tested** |
| Content Sync bootstrap | **Not tested** |
| Production deploy | **Not done** (requires your approval) |

Do not treat Phase 1 as live-verified until you enter credentials and the admin UI shows actual Passed/Failed rows.

## How to verify

1. Set API env `QURAN_QF_CREDENTIALS_KEY` (generate: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`).
2. Run API against this worktree; open Hub as platform admin.
3. Go to **Learning → Quran → Settings**.
4. Choose **Production**, enter Client ID + Client Secret, Save.
5. Click **Test Connection**, then **Run API Diagnostics**.
6. On **Reciters**: Discover, then **Run coverage audit (priority)** (long-running; pause/resume supported).
7. Share the on-screen diagnostics table + coverage report before Phase 2.

## Next

Phase 2 starts only after you review live diagnostics/coverage results.
