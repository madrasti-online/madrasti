# Madrasti

Monorepo for **Madrasti.online**: school learning hub + custom online classroom platform.

## Apps

| App | Path | Stack | Purpose |
|-----|------|-------|---------|
| Hub | `apps/hub` | TanStack Start + Vite | Marketing site / learning hub UI |
| Classroom web | `apps/web` | Next.js + React + TypeScript | Live classroom UI |
| API | `apps/api` | Python FastAPI | Users, classes, permissions, LiveKit tokens |
| Mobile | `apps/mobile` | React Native (stub) | Android / iPhone later |

## Infra

Local database is **MariaDB** on this PC (`madrasti` database).

`infra/docker-compose.yml` is prepared for Redis, LiveKit, API, web, and Nginx later (no Postgres). Docker is optional for Phase 0.

## Docs

- `docs/architecture-classroom.md` — classroom architecture plan
- `docs/Madrasti_Cursor_Project_Brief.md` — product brief for Cursor
- `docs/madrasti_complete_project_master.md` — full product master
- `docs/madrasti_online_and_ai_learning_idea.md`
- `docs/Madrasti_Project_Concept_and_Pricing.md`

## Quick start (dev)

### Hub (existing UI)

```bash
cd apps/hub
npm install
npm run dev
```

### Classroom API

```bash
cd apps/api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

### Classroom web

```bash
cd apps/web
npm install
npm run dev
```

## Teaching tool candidates

H5P, QuizDock, Whitebophir, Jackpoll, LiveKit Egress — evaluate maintenance, licensing, and API fit before committing.

## Remote deploy

Deferred. When ready: configure secrets on the server, then bring up `infra/docker-compose.yml` behind HTTPS.
