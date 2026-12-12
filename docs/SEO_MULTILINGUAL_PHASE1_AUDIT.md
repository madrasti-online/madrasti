# Phase 1 — Web SEO & multilingual audit

Date: 2026-12-12  
Branch: `feat/arabic-library-run-01`  
Scope: hub + API web only (mobile out of scope; lesson Translate dropped)

## Reused (do not rebuild)

| Area | Status | Location |
|------|--------|----------|
| TanStack Start SSR + Router | Working | `apps/hub` |
| 24 locale public URLs `/{locale}/…` | Working | `$locale.tsx`, `public-locales.ts` |
| Legacy unprefixed → 301 | Working | `legacy-public-redirect.ts` |
| Public JSON catalogs (24) | Working | `apps/hub/src/locales/public/*.json`, `apps/api/app/data/i18n/public/*.json` |
| Public translations admin | Working | System → Public translations (`AdminPublicI18n`) |
| SEO admin (basic) | Working | Growth → SEO & indexing (`AdminSeo`) |
| Sitemap index + per-locale XML + hreflang | Working | `modules/seo`, nginx proxies |
| IndexNow (manual admin ping) | Working | `services/indexnow.py` → IndexNow / Bing / Yandex |
| GSC / Bing meta verification fields | Partial | stored in `seo_settings`, injected client-side only |
| Portals EN/AR | Unchanged this wave | `i18n.tsx` |

## Gaps addressed in this program

1. SSR `html lang` / `dir` (shell was always `en`)
2. Admin enable/disable locales + default / x-default
3. SEO admin left submenu (11 sections) under existing Growth → SEO
4. SSR verification meta; JSON-LD; stronger public meta
5. IndexNow history + event-driven notify hooks
6. GSC / Bing / DataForSEO API surfaces (credentials required; show Not Connected until set)
7. Technical audit + activity/cost stubs under SEO module APIs

## Explicit non-goals

- Mobile app (`apps/mobile`, `packages/i18n`)
- Lesson / educational Translate button
- Portal 12-language rewrite
- Google Indexing API for ordinary pages
- Mock production dashboard data
