# Madrasti Lovable MCP (read-only)

Remote **Model Context Protocol** server so [Lovable](https://lovable.dev) (or any MCP client) can inspect Madrasti’s **design system**, **MAD-AR curriculum**, **Quran structure**, and **read-only database schema** while designing UI.

This is separate from `apps/mcp-selfstudy` (content studio). This server is **design-oriented** and **mutation-free**.

## Tools

| Tool | Purpose |
| --- | --- |
| `get_design_system` | Colors (light/dark), typography, components, icons, asset hints |
| `get_mobile_app_models` | Progress, goals, streaks, bookmarks, audio, quiz contracts |
| `get_lesson_curriculum` | Tracks, L1–L6, skills/prereqs, categories, lesson counts |
| `get_lesson_detail` | One lesson: flow, pages, activities (`MAD-AR-xxxx` or numeric id) |
| `get_quran_structure` | Surah list + reciters + audio URL patterns |
| `get_ayah_sample` | Sample Uthmani ayahs for a surah |
| `get_database_schema` | Tables, columns, PKs, FKs |
| `get_sample_data` | Sanitized sample rows (limit ≤ 20; auth, billing, settings, and secret tables blocked) |

## Setup

```bash
cd apps/mcp-lovable
cp .env.example .env
# Edit .env: AUTH_TOKEN (24+ chars) and DATABASE_URL (same MySQL as apps/api)
npm install
npm run dev          # tsx watch — http://127.0.0.1:8030
# or
npm run build && npm start
```

### Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `AUTH_TOKEN` | yes | Bearer token; min 24 characters |
| `DATABASE_URL` | yes | `mysql://…` or `mysql+aiomysql://…` |
| `PORT` | no | default `8030` |
| `HOST` | no | default `127.0.0.1`; use `0.0.0.0` in Docker / tunnels |

Prefer a **read-only MySQL user** in production. The server also forces `TRANSACTION READ ONLY` and rejects mutating SQL.

## Endpoints

| Method | Path | Auth | Role |
| --- | --- | --- | --- |
| `GET` | `/health` | no | Liveness + DB ping |
| `POST`/`GET`/`DELETE` | `/mcp` | Bearer | **Streamable HTTP** (use this for Lovable) |
| `GET` | `/sse` | Bearer | Legacy SSE stream |
| `POST` | `/messages?sessionId=…` | Bearer | SSE message channel |

## Connect Lovable (production)

**Public URL (after deploy):** `https://api.madrasti.online/mcp-lovable/mcp`

Lovable → **Connectors** → **Add custom** → **MCP server**:

1. **Server name:** `Madrasti design`
2. **Server URL:** `https://api.madrasti.online/mcp-lovable/mcp`
3. **Authentication:** Bearer token or API key → paste `AUTH_TOKEN` from the server env file  
   (`/www/madrasti/apps/mcp-lovable/mcp-lovable.env`)
4. Click **Add server**

Then ask Lovable, for example:

> Using the Madrasti design connector, call `get_design_system` and `get_lesson_curriculum`, then redesign the mobile Self Study home with our teal/saffron tokens and real MAD-AR lesson structure.

### Live deploy (voxbulk / `/www/madrasti`)

```bash
# From a machine with the repo (after commit+push), sync then on the server:
cd /www/madrasti/apps/mcp-lovable
npm ci
npm run build
# mcp-lovable.env: AUTH_TOKEN, DATABASE_URL (from apps/api/.env), BASE_PATH=/mcp-lovable,
#   API_INTERNAL_URL=http://127.0.0.1:8010, HOST=127.0.0.1, PORT=8030
sudo cp deploy/madrasti-mcp-lovable.service /etc/systemd/system/
# Add deploy/nginx-mcp-lovable.snippet.conf into api.madrasti.online HTTPS server
sudo systemctl daemon-reload
sudo systemctl enable --now madrasti-mcp-lovable
sudo nginx -t && sudo systemctl reload nginx
curl -s https://api.madrasti.online/mcp-lovable/health
```

Existing Self Study MCP stays at `https://api.madrasti.online/mcp` (port 8026).

### Expose publicly (pick one)

**ngrok**

```bash
# Terminal 1 — MCP on all interfaces
HOST=0.0.0.0 npm run dev

# Terminal 2
ngrok http 8030
# Use the https://….ngrok-free.app URL (or …/mcp) in Lovable
```

**Cloudflare Tunnel**

```bash
cloudflared tunnel --url http://127.0.0.1:8030
```

**Railway / Fly / container**

- Set `HOST=0.0.0.0`, `PORT` from the platform, `AUTH_TOKEN`, `DATABASE_URL`
- Put HTTPS in front; never expose without Bearer auth

## Local smoke checks

```bash
curl -s http://127.0.0.1:8030/health

curl -s -H "Authorization: Bearer $AUTH_TOKEN" http://127.0.0.1:8030/
```

## Safety

- All queries are **read-only**
- Sample rows redact emails / phones / secret-looking columns
- `users`, payments, tokens, and similar tables cannot be sampled
- Tafsir is **not** in the product DB — tools say so explicitly (do not invent it)
- Educational content architecture remains locked; this MCP does not write lessons

## Related

- Existing content MCP: `apps/mcp-selfstudy` (Streamable HTTP at `/mcp` on the API host)
- Design zip for Lovable: `lovable-design-pack/`
- Live REST API pack for a Lovable Expo app: `lovable-api-pack/`
- Architecture baseline: `docs/EDUCATIONAL_CONTENT_ARCHITECTURE_BASELINE.md`
