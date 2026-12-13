# Engagement delivery status

Phase 1 audit: `docs/ENGAGEMENT_PHASE1_AUDIT.md`

## Phase 2 — Chatwoot settings in Madrasti Admin

- Encrypted Chatwoot URL, account ID, API token, Agent Bot secret
- Test connection, webhook `POST /api/v1/webhooks/chatwoot`
- Isolation: reject webhooks and API responses for any other Chatwoot account

## Phase 3 — Channels (Chatwoot-native only)

Per-channel enable + AI mode (approval / auto / human) in Admin. Website widget loads only when website channel is enabled and a website token is stored. Owner still connects WA/FB/IG/TikTok in the Madrasti Chatwoot UI.

## Phase 4 — Public comments

Deferred (Chatwoot 4.20.1 has no native comment inbox). No Graph API.

## Phase 5 — DeepSeek chat LLM + KB

`deepseek_chat` multi-turn + tools. Study JSON client unchanged. Admin knowledge articles with local embeddings.

## Phase 6 — Tools, identity, leads

Allowlisted tools, verification links, lead pipeline.

## Helpdesk

Frappe `HD Ticket` allowlisted. Admin Tickets UI proxies Frappe. Install Helpdesk on `hr.madrasti.online` remains an owner-gated bench step if the app is not present.

## Phase 7 — Admin

Customer Engagement group (Arabic: خدمة العملاء والمبيعات) with Overview, Inbox, Leads, Tickets, AI, Knowledge, Automation, Reports, Integrations, Audit.

## Phase 8

HMAC, idempotency table, account mismatch 403, prompt-injection refuse, spend caps, emergency stop, handover lock, recovery worker unit `deploy/madrasti-engagement-worker.service`.
Protection tests: `python apps/api/scripts/test_engagement_protection.py`

## Live as of 2026-12-13

- Chatwoot rails/sidekiq restarted only; `https://chat.menasim.com` returns HTTP 200.
- Isolated Chatwoot account **Madrasti** (`account_id=2`) with Website inbox and Agent Bot. Token isolation: own inboxes 200, other account 401.
- Encrypted settings stored in Madrasti API. Website widget config endpoint is live; channels stay in **approval** mode (no auto-reply).
- Frappe apps on `hr.madrasti.online`: helpdesk 16.3.0 + telephony dependency. HR site HTTP 200 after worker restart. Staff UI is Madrasti Admin tickets, not the Frappe desk.
- Public FB/IG comments: not implemented (Chatwoot 4.20.1 has no native comment inbox).
- Owner still connects WhatsApp, Messenger, Instagram, TikTok in the Madrasti Chatwoot UI (G2/G3). Auto-reply stays off until G5.

Channels are not marked Working until live send/receive evidence exists.
