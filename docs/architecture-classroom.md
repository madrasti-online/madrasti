# Madrasti Online Classroom — Architecture Plan

Status: scaffold only. Remote production install comes later.

## Goals

Build a custom online classroom for Madrasti schools that supports teacher/student accounts, scheduled sessions, LiveKit A/V, chat, raise-hand/reactions, whiteboard/quizzes/polls (via vetted integrations), attendance, recording, and teacher moderation controls.

Product context: see `Madrasti_Cursor_Project_Brief.md` and `madrasti_complete_project_master.md`. Online classes must stay **provider-friendly** at the domain layer (session + join + recording records), even though LiveKit is the first A/V provider.

## Monorepo layout

| Path | Role |
|------|------|
| `apps/hub` | Existing marketing / school learning hub (TanStack Start + Vite) |
| `apps/web` | Next.js + React + TypeScript classroom UI |
| `apps/api` | Python FastAPI — users, courses, classes, permissions, LiveKit tokens |
| `apps/mobile` | React Native placeholder (Expo later) |
| `packages/shared` | Shared TypeScript types |
| `infra/` | Docker Compose, LiveKit config, Nginx |
| `docs/` | Product briefs + this architecture note |

## Runtime stack

```
Browser / Mobile
    │
    ├─ apps/web (Next.js) ──────────────┐
    └─ apps/mobile (later)              │
                                        ▼
                              Nginx (TLS + reverse proxy)
                          ┌─────────────┴─────────────┐
                          ▼                           ▼
                   apps/api (FastAPI)            LiveKit SFU
                          │                           │
              ┌───────────┼───────────┐               │
              ▼           ▼           ▼               ▼
         MariaDB/MySQL  Redis    (object storage)  Redis (LiveKit)
```

- **MariaDB/MySQL**: users, orgs/schools, enrollments, class schedules, attendance, permissions, recording metadata.
- **Redis**: API cache / presence helpers; LiveKit multi-node coordination.
- **LiveKit**: webcam, mic, screen share, data channels (chat/reactions), Egress for recordings.
- **Nginx**: HTTPS termination and routing `/` → web, `/api` → FastAPI.
- **Docker Compose**: local and remote service orchestration.

## Domain model (first cut)

Keep classroom objects school-scoped (tenant isolation).

- `Organisation` / school
- `User` + membership roles (`school_admin`, `teacher`, `student`, `parent`, …)
- `Course` / programme (optional link to school catalog)
- `ClassGroup` (cohort)
- `ClassSession` (scheduled live meeting)
  - provider = `livekit`
  - `provider_room_id`
  - schedule window, host teacher, join policy
- `SessionParticipant` (role, join/leave, mute state)
- `AttendanceRecord`
- `Recording` (egress id, storage URI, retention, visibility)
- `ChatMessage` / `Reaction` / `HandRaise` (or LiveKit data-only initially, then persist)

Authorization must be enforced in the API, not only in the UI.

## Classroom feature map

| Feature | Primary owner | Notes |
|---------|---------------|-------|
| Teacher/student accounts | FastAPI + Postgres | Reuse Madrasti roles; JWT/session later |
| Create & schedule classes | FastAPI + web | CRUD already stubbed in API |
| Webcam / mic controls | LiveKit client in `apps/web` | Track mute/unmute |
| Background blur / virtual backgrounds | LiveKit / browser processors | Progressive enhancement |
| Screen sharing | LiveKit | Teacher + optional student permission |
| Live chat | LiveKit data channel → optional persist | Start ephemeral, then store |
| Raise hand / reactions | LiveKit data messages | Teacher UI surfaces queue |
| Student video grid | LiveKit React components | Pagination for large rooms |
| Interactive whiteboard | Integration candidate (e.g. Whitebophir) | Evaluate license/API first |
| Quizzes / polls | H5P / QuizDock / Jackpoll candidates | Embed or launch-out; do not hard-couple yet |
| Attendance | FastAPI on join/leave + teacher overrides | |
| Recording / playback | LiveKit Egress + storage + Recording table | Retention configurable |
| Teacher controls | LiveKit room admin + API permissions | Mute, remove, publish rights |

## Integration candidates (not committed)

Before adopting H5P, QuizDock, Whitebophir, or Jackpoll, verify:

1. Maintenance activity and release cadence  
2. License compatibility with commercial SaaS  
3. Embed / API auth model  
4. Self-host vs SaaS operational cost  
5. How results map back into Madrasti attendance/grades  

Until then, keep extension points: `ToolLaunch` with `provider`, `launch_url`, `session_id`, `result_webhook`.

## API surface (initial)

Base: `/api/v1`

- `POST /auth/login` — placeholder token + role
- `GET|POST /classes` — schedule sessions
- `GET /classes/{id}`
- `POST /livekit/token` — room join JWT (teacher gets room admin)
- `GET /health` — liveness

Next increments: real auth, org scoping, participant roster, attendance endpoints, egress start/stop, recording list.

## Frontend responsibilities (`apps/web`)

1. Auth gate (teacher vs student UX)
2. Pre-join device check
3. Live room (grid, controls, chat, hand raise)
4. Teacher moderation panel
5. Schedule / upcoming sessions
6. Recording playback page

`apps/hub` stays the public/marketing and school-directory experience. Do not rewrite hub into Next.js unless a later task explicitly requires it. Classroom deep-links can open `apps/web`.

## Mobile (`apps/mobile`)

React Native later. Share auth + LiveKit room tokens with the same API. Prefer Expo for first Android/iOS build.

## Deployment plan (later, remote)

1. Install Docker + Compose on the server  
2. Set secrets: Postgres, LiveKit keys, JWT signing, object storage  
3. TLS via Nginx (or Caddy) with real domain  
4. `docker compose -f infra/docker-compose.yml up -d --build`  
5. Run DB migrations once Alembic/SQLAlchemy models exist  
6. Configure LiveKit TURN/ICE for real-world NATs  
7. Object storage for egress recordings  

Local note: Docker is not installed on this Windows machine yet; compose files are ready for when it is, and for the remote host.

## Implementation sequence

1. **Done**: monorepo scaffold, hub import, API/web stubs, compose, docs  
2. Real Postgres models + migrations + auth  
3. LiveKit room join UI in `apps/web`  
4. Teacher controls + attendance  
5. Chat / reactions / raise hand  
6. Egress recording + playback  
7. Evaluate whiteboard/quiz/poll integrations  
8. React Native companion  
9. Harden for remote production (TLS, backups, monitoring)

## Design / product constraints

From the Cursor project brief:

- Inspect existing hub design before inventing new visual systems for shared brand surfaces.
- Do not invent business rules silently; ask when ambiguous.
- Prefer extending structures over duplicate modules.
- Online class billing/add-ons are variable-cost; keep usage metering hooks in mind for recordings and heavy sessions.
