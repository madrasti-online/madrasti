# Public website 24-language localisation — delivery report

Date: 2026-05-11  
Branch: `feat/arabic-library-run-01`  
Scope: public hub website only (portals / mobile / educational content unchanged)

## Completed languages (24/24)

| Code | Native name | Coverage | Notes |
|------|-------------|----------|-------|
| ar | العربية | 100% | Source + catalog |
| en | English | 100% | Master catalog |
| fr | Français | 100% | AI draft |
| de | Deutsch | 100% | AI draft |
| nl | Nederlands | 100% | AI draft |
| sv | Svenska | 100% | AI draft |
| nb | Norsk | 100% | AI draft |
| da | Dansk | 100% | AI draft |
| fi | Suomi | 100% | AI draft |
| es | Español | 100% | AI draft |
| it | Italiano | 100% | AI draft |
| pt | Português | 100% | AI draft |
| pl | Polski | 100% | AI draft |
| ru | Русский | 100% | AI draft |
| uk | Українська | 100% | AI draft |
| bs | Bosanski | 100% | AI draft |
| sq | Shqip | 100% | AI draft |
| tr | Türkçe | 100% | AI draft |
| ur | اردو | 100% | AI draft · RTL |
| fa | فارسی | 100% | AI draft · RTL |
| bn | বাংলা | 100% | AI draft |
| so | Soomaali | 100% | AI draft |
| id | Bahasa Indonesia | 100% | AI draft |
| ms | Bahasa Melayu | 100% | AI draft |

Coverage = non-empty `text` for all **273** master keys vs `en.json` (file defaults).  
Verified by `apps/api/tests/test_public_i18n_catalogs.py`.

## Implementation changes

### Routing / SEO
- Durable public URLs: `/{locale}/...` for home, discovery, legal, FAQ, pricing, auth entry, contact, report, register, assessment funnel.
- Legacy unprefixed public URLs **301** to `/{detected-or-preferred-locale}/...` via Accept-Language + cookie (`madrasti_public_lang`).
- Portals remain unprefixed (`/dashboard`, `/study`, …) with **AR/EN only**.
- OAuth `/auth/callback` and `/reset-password` stay unprefixed.
- Sitemap **index** at `/sitemap.xml` + per-locale `/sitemaps/{locale}.xml` with xhtml hreflang alternates.
- Nginx + Vite proxy updated for `/sitemaps/`.
- Canonical + reciprocal hreflang + `x-default` (en) helpers in `public-seo.ts`.

### Translation system
- Catalogs: `apps/api/app/data/i18n/public/{locale}.json` (mirrored under hub `src/locales/public/` for SSR).
- Format: each key has `{ "en": "...", "text": "..." }`.
- API: `GET/PUT /api/v1/i18n/public/{locale}.json`, completeness, admin list, reset override.
- Admin UI: Dashboard → System → **Public translations** (download / upload / coverage).
- DB overrides win over file defaults; download exports effective merge.
- Public `t()` bridges into catalogs via `setPublicLocaleOverride` so existing English-key call sites work on public pages.

### UX
- Globe searchable language selector (Arabic first, English second, native names).
- Cookie consent banner + settings (Switch); GA4/pixels gated until analytics consent.
- FAQ (`/{locale}/faq`) — authored EN/AR conceptually, AI-translated to all 24.
- Pricing (`/{locale}/pricing`) from existing school package copy.
- RTL for `ar` / `ur` / `fa`; extra fonts for Bengali + Arabic script.

### Boundaries respected
- Mobile / `@madrasti/i18n` unchanged.
- Educational library, lessons, games, Quran verses/system unchanged.
- School/tutor **names** and UGC: Arabic fields only when public locale is `ar`; never fabricated translations.

## Automated test results

- `pytest apps/api/tests/test_public_i18n_catalogs.py` → **8 passed** (completeness, RTL, Accept-Language aliases, upload validation, sitemap index).
- `vitest src/lib/public-locales.test.ts` → **5 passed** (order, aliases, RTL, URLs, translatePublic for all 24).

## Browser test results

Not run against a live browser session in this implementation pass. Recommended manual smoke before deploy:

1. Open `/` → expect 301 to `/{locale}` from Accept-Language.
2. Switch language via globe → URL prefix changes; preference persists.
3. Spot-check `/ar`, `/en`, `/fr`, `/ur`, `/fa`, `/bn` for nav/footer/FAQ/pricing.
4. Confirm `/dashboard` language toggle remains EN↔AR only.
5. Confirm cookie banner blocks GA until accept; settings save.
6. Fetch `/sitemap.xml` and `/sitemaps/fr.xml`.

## SEO verification results

- Locale-prefixed routes + head helpers for title/description/OG/canonical/hreflang.
- Sitemap index lists all 24 locale sitemaps.
- Robots defaults disallow dashboard/study/auth/register trees.
- Auth entry under locale is `noindex`.
- **Unresolved SEO:** per-locale OG images not created (shared default image strategy). Legal **body** HTML remains English unless uploaded per locale (chrome localised; AI legal bodies not yet stored as full multi-locale legal docs).

## Unresolved issues

1. **Legal document bodies** are still English source in `legal_docs`; UI chrome is translated. Full per-locale legal body JSON / counsel review is pending — treat AI marketing translations as drafts, not legal sign-off.
2. **Homepage / discovery deep links** that still use typed `Link to="/schools/$slug"` are not locale-prefixed yet (list/chrome links are). Prefer follow-up to route slug cards through `LocaleLink`.
3. **Native-speaker QA** recommended for Somali, Albanian, Bosnian, Urdu, Bengali.
4. **Live deploy** not performed in this session (commit/push/deploy per single-source rule still required).
5. Full browser matrix across 24 locales not executed here.

## Deployment status

**Not deployed.** Code is in the working tree on `feat/arabic-library-run-01`. Requires: commit → push → server deploy from that commit → nginx reload for `/sitemaps/` → smoke test production.

## Key paths

- Hub locales: `apps/hub/src/lib/public-locales.ts`, `apps/hub/src/lib/public-i18n.tsx`
- Catalogs: `apps/api/app/data/i18n/public/`, `apps/hub/src/locales/public/`
- FAQ: `apps/api/app/data/i18n/faq/`, `apps/hub/src/locales/faq/`
- API: `apps/api/app/api/v1/public_i18n.py`, `apps/api/app/services/public_i18n.py`
- Admin: `apps/hub/src/components/dash/AdminPublicI18n.tsx`
- SEO: `apps/api/app/modules/seo/__init__.py`, `apps/api/app/main.py`
