# Local / remote Docker stack

Docker Desktop is not required on this PC yet — compose files are ready for the remote server later.

## Services
- `postgres` — PostgreSQL 16
- `redis` — LiveKit coordination + cache
- `livekit` — WebRTC SFU
- `api` — FastAPI (`apps/api`)
- `web` — Next.js classroom UI (`apps/web`)
- `nginx` — reverse proxy on port 80

## Start (when Docker is available)

```bash
cd infra
docker compose up --build
```

Classroom web: http://localhost:3000  
API docs: http://localhost:8000/docs  
Via nginx: http://localhost/
