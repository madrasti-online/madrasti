# Madrasti omnichannel engagement — Phase 1 audit

Date: 2026-12-13  
Branch: `feat/arabic-library-run-01`  
Chatwoot host: `https://chat.menasim.com` (`/www/chatwoot`, image `chatwoot/chatwoot:v4.20.1-ce`)

This report compares the Madrasti repository with the live server. Production config does **not** match the repo for Chatwoot (repo has none).

## Completed functionality (audit only)

| Area | Repo | Live server |
|------|------|-------------|
| Chatwoot integration in Madrasti | None | Shared CE stack used by menaSIM |
| Customer support | School/tutor DMs, enrol enquiries, safeguarding, Expo push, SMTP `support@madrasti.online` | Same plus menaSIM Chatwoot (separate product) |
| DeepSeek | Study JSON generation + Self Study coach | Key stored for study; no support agent |
| Frappe | ERPNext / HRMS / Insights client | `hr.madrasti.online` — Helpdesk **not** installed |
| Webhooks | Stripe only | Chatwoot webhooks for menaSIM only |
| Admin Customer Engagement | Missing | — |

## Reused patterns (no menaSIM data)

- Chatwoot Agent Bot HMAC + inbound extract (rewrite in Madrasti)
- Fernet secret storage (Quran `crypto.py`)
- `platform_settings` masking + admin Test buttons
- Stripe webhook signature verification
- MCP allowlist/audit for tools
- Local embeddings (`study/embeddings.py`)
- Expo `send_expo_push`
- Password-reset fingerprint tokens for identity links

## Chatwoot infrastructure (live)

- Compose project `chatwoot`; Rails bound `127.0.0.1:3000`; Postgres/Redis internal only
- `FRONTEND_URL=https://chat.menasim.com`, `ENABLE_ACCOUNT_SIGNUP=false`
- Meta env keys present (`FB_APP_ID` set); TikTok keys not listed in `.env` key dump
- Health (2026-12-13 evening): rails **healthy** after Chatwoot compose restart of `rails` + `sidekiq` only; public GET **HTTP 200**. Earlier that day rails was unhealthy with `ThreadError: can't create Thread` under swap pressure.
- Swap: dedicated `/swapfile_chatwoot_4g` **100% used**
- Isolation: multi-account CE; Madrasti must use a **new account ID** and that account’s token only

Native channels on v4.20.1: Website, WhatsApp, Facebook, Instagram DM, Email, TikTok DM.  
**Not native:** Snapchat (dropped), public FB/IG comments (deferred).

## Inaccessible / missing credentials (at audit time)

- Madrasti Chatwoot Account ID / API token / Agent Bot secret (not created yet)
- Super Admin password (file exists on server; not copied into Madrasti)
- menaSIM Chatwoot account internals (intentionally unread for isolation)
- TikTok App ID/Secret for this install
- Meta App Review status for Madrasti pages (owner-owned; not verified here)
- Frappe Helpdesk (app not installed)

## Manual owner steps remaining after this phase

1. Restart Chatwoot stack (G0) if still 500
2. Connect WA / FB / IG in Chatwoot UI for the Madrasti account (G2)
3. TikTok Business Messaging approval (G3)
4. Approve Helpdesk bench install if not already done (G4)
5. Enable auto-replies only after test evidence (G5)

## Production readiness (Phase 1)

Audit complete. No production channels. Do not mark any channel Working.
