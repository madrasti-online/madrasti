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

## Phase A (2026-12-13) — Intelligent advisor core

- Advisor system prompt (educational advisor rules) + conversation context tool
- Richer KB fields (questions, audience, keywords, URLs, draft/published/archived, priority)
- Unanswered questions queue + create draft article from question
- Admin Playground (no Chatwoot send)
- Live tools: school modules, Self Study plans, Quran free-country check, policy links, default tutor commission
- Same agent for Website / WhatsApp / Messenger / Instagram via Chatwoot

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

## Phase C — channel go-live (2026-12-13)

- Chatwoot inboxes present: Website (8), Messenger (9), Instagram (10). WhatsApp inbox not created yet.
- Madrasti Agent bot (`id=2`, webhook `https://madrasti.online/api/v1/webhooks/chatwoot`) linked to Website + Messenger + Instagram.
- Admin `POST /modules/engagement/admin/sync-channels` maps inbox IDs and enables those channels.
- **HMAC fix:** Chatwoot signs with `AgentBot#secret`, not `access_token.token`. Wrong secret caused 401 and no AI replies; corrected live on 2026-12-13.
- Website / Messenger / Instagram set to **auto** after HMAC fix so customers get live replies.
- Owner still needs to add WhatsApp (and TikTok if required) in the Madrasti Chatwoot UI.
