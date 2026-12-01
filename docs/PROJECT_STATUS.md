# Madrasti — project status

## Current wave
**Soft-launch prep** (before upload / staging cutover)

## Priority lock
- **Do now:** staging deploy readiness (env, nginx SEO, prod-safe payments/demo, curated listings)
- **Leave to the end:** further live-class work, whiteboard, quizzes/polls, recording, Mautic, AI learning, RN parent app

## Soft-launch (coded)
- Production env examples: `apps/api|.hub|.web/.env.production.example`
- Nginx: `infra/nginx/madrasti.online.conf` (hub + API + robots/sitemap/IndexNow)
- Simulate pay + Stripe/PayPal fallback disabled when `ENVIRONMENT=production`
- Demo login panel hidden when `VITE_ALLOW_DEMO_LOGIN=false`
- Public directory/sitemap hide `demo-*` slugs in production
- Admin soft-launch readiness: `GET /api/v1/admin/settings/readiness` + UI on Platform settings
- Checklist: `docs/GO_LIVE.md`
- Legal: `/terms`, `/privacy`
- **Live role dashboards** (no fake DashPage nav): admin schools/tutors/users/orders; school staff/settings/messages; tutor classes/bookings/profile; parent schools/courses/messages/account; forgot-password API

## Phase 5 — Live classroom (paused — good enough for now)
- LiveKit Cloud join, hub sessions, chat, raise-hand, teacher mute
- Teacher code: `TEACH-DEMO-2026`
- Classroom web: http://127.0.0.1:3000

## Easy wave (done locally)
- School announcements → parent School updates (`/dashboard/announcements`, `/dashboard/updates`)
- Admin platform settings (`/dashboard/settings`): Stripe / PayPal / bank wire + Google / Facebook / Apple, with **Test** buttons
- Social login wired (needs keys + enable flags in admin settings; redirects via `/auth/callback`)
- SEO ready: `/robots.txt`, `/sitemap.xml`, IndexNow key file + admin ping (`/dashboard/seo`), public meta/GA bootstrap

## Phase 0–4 ✅
Convert schools, parent network, ecosystem (marketplace + fees) — local complete.

## How to run locally (Windows)
```powershell
cd C:\Madrasti
.\scripts\start-local.ps1
```

- API: http://127.0.0.1:8000/docs  
- Hub: http://127.0.0.1:5173  
- Classroom: http://127.0.0.1:3000  

## Demo accounts
| Email | Password | Role |
|-------|----------|------|
| admin@madrasti.online | Password123! | Platform admin |
| school@madrasti.online | Password123! | School admin |
| parent@madrasti.online | Password123! | Parent |
| tutor@madrasti.online | Password123! | Tutor |

## End of roadmap (later)
Whiteboard / recording / classroom harden → Mautic → AI learning app → RN parent app (QR camera)

AI learning stays **deferred** (not building now).
