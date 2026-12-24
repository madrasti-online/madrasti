# Madrasti API pack for Lovable (Expo / React Native)

Give this folder to Lovable when you want an iPhone / Android app that shows **real Madrasti users and data**.

Madrasti already has the backend. Do **not** let Lovable create a new Supabase / built-in user database. The Expo app must call the live API.

| What | URL |
| --- | --- |
| API base | `https://api.madrasti.online/api/v1` |
| Health | `https://api.madrasti.online/api/v1/health` |
| Mobile OpenAPI | `https://api.madrasti.online/openapi-mobile.json` |
| Full OpenAPI | `https://api.madrasti.online/openapi.json` |
| Interactive docs | `https://api.madrasti.online/docs` |
| Design MCP (read-only curriculum / theme) | `https://api.madrasti.online/mcp-lovable/mcp` |

## Files in this pack

| File | Use |
| --- | --- |
| `LOVABLE_PROMPT.md` | Paste into the Lovable chat as the first message |
| `KNOWLEDGE.md` | Add as a Lovable knowledge / instructions file |
| `openapi-mobile.json` | Upload as the API contract. Prefer the live URL after deploy so it stays current |
| `samples/` | Live JSON for routes whose OpenAPI schema is empty, plus current public plans, rates, and sign-in providers |

## How to connect it in Lovable

1. Create a **native mobile app** project (iPhone and Android). Say that clearly, or Lovable will build a website.
2. Upload `openapi-mobile.json` (or point Lovable at `https://api.madrasti.online/openapi-mobile.json`).
3. Paste `KNOWLEDGE.md` into project knowledge.
4. Paste `LOVABLE_PROMPT.md` into chat.
5. Tell Lovable to use **direct API calls** from the Expo app:
   - login → store tokens in Expo SecureStore
   - send `Authorization: Bearer <access_token>`
   - refresh with `POST /auth/refresh`
6. Do **not** use a Custom Connector with one shared API key. Madrasti auth is per-user JWT. A shared key would show the wrong person's children, fees, and lessons.
7. Preview in the Lovable phone frame, then install on a real device. Native apps do not need CORS. The browser preview does, and the API now allows Lovable preview hosts.

## What “real data” means

After a parent, student, teacher, or tutor signs in, every list comes from that account:

- `/auth/me` — who is signed in
- parent children, attendance, fees, messages
- student homework, agenda, self-study today
- public schools / tutors (no login)

There is no endpoint that dumps every user. That is intentional: this is a family and school product.

## Existing apps

- Website: `https://madrasti.online`
- Current Expo app in this repo: `apps/mobile` (already talks to the same API)
- Design-only pack: `lovable-design-pack/` (sample people, not live records)
