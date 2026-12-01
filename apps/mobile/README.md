# Madrasti Mobile (Expo)

Native app for **parent / teacher / student**. Design source of truth: the Madrasti learning-hub phone UI. Web counterparts stay in `apps/hub`.

## API

- **Production (code target):** `https://api.madrasti.online/api/v1`
- **Today (device on LAN):** set in `.env`

```env
EXPO_PUBLIC_API_URL=http://192.168.0.197:8000/api/v1
```

PC hotspot: `http://192.168.137.1:8000/api/v1`

## Run

```bash
# terminal 1 — API (listen on all interfaces for the phone)
cd apps/api
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# terminal 2 — Expo
cd apps/mobile
npm start
```

## i18n

Shared strings: `packages/i18n/locales/en.json` and `ar.json`.

## APK builds

**Preferred next time: local on this laptop**

```powershell
cd apps/mobile
$env:GRADLE_USER_HOME = "C:\g"
npm run build:apk
```

Needs Android SDK + Java 17. On Windows, if CMake/ninja hits path-length errors, build from a short copy (e.g. `C:\ma`) or use cloud once: `npm run build:apk:cloud`.
