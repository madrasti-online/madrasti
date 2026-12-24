# Madrasti Classroom / Platform API

FastAPI + **MariaDB/MySQL** modular backend.

## Local setup

```powershell
cd apps\api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
python scripts\seed.py
uvicorn app.main:app --reload --port 8000
```

- Health: http://localhost:8000/api/v1/health  
- Docs: http://localhost:8000/docs  
- OpenAPI: http://localhost:8000/openapi.json  
- Mobile OpenAPI (Lovable / Expo): http://localhost:8000/openapi-mobile.json  

MariaDB local defaults (dev only):

- DB: `madrasti`
- User: `madrasti` / `madrasti_local_dev`

## Module layout

New features go under `app/modules/<code>/` and call `register_module(...)`.
Do not scatter entitlement checks; use `app.core.entitlements`.
