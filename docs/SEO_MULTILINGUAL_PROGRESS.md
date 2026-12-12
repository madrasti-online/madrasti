# Web SEO multilingual — progress

Updated: 2026-12-12  
Branch: `feat/arabic-library-run-01`  
Scope: web SEO only (no mobile, no lesson Translate)

## Done in this pass

### Phase 1
- Audit: `docs/SEO_MULTILINGUAL_PHASE1_AUDIT.md`

### Phase 2–3 (locale + catalogs)
- SSR `html lang` / `dir` from public locale path segment (`apps/hub/src/routes/__root.tsx`)
- Admin enable/disable locales, default + x-default under SEO → Integrations
- All 24 JSON catalogs unchanged and retained
- Sitemaps honor enabled locales + configurable x-default

### Phase 5–7 (SEO admin + APIs)
- Growth → SEO & indexing rebuilt with **11-section left submenu**
- New models: `seo_indexnow_submissions`, `seo_api_usage`, `seo_url_status` + SeoSettings extensions
- APIs under `/api/v1/modules/seo/admin/*` (overview, indexnow history, audit, performance, keywords, competitors, recommendations, activity, pages, url-inspect)
- IndexNow history + usage logging (Bing / Yandex / IndexNow hub)
- GSC / Bing / DataForSEO show **Not Connected** until credentials saved (no mock stats)
- SSR Google/Bing verification meta via root loader
- Default OG image + JSON-LD (Organization + WebSite) on home `publicHead`
- Technical audit runner
- Event helper: `app.services.seo_notify.notify_public_paths`
- Guide drawer on SEO admin (instructions off-page)

### Tests
- `pytest tests/test_public_i18n_catalogs.py tests/test_seo_admin_surfaces.py` → **13 passed**

## Still needed (next sessions)

1. Wire `notify_public_paths` into school/tutor publish/update handlers
2. Full GSC Search Analytics + URL Inspection client once OAuth credentials provided
3. Full Bing Webmaster + DataForSEO live clients with spend limits
4. DeepSeek AI recommendations from verified data + review queue
5. Entity-level school/tutor titles + School/Person JSON-LD on listing pages
6. Production deploy + live HTML verification (owner approval)
7. Owner config: GSC OAuth, Bing API key, DataForSEO login, IndexNow key on production, default OG image asset at `/og-default.png`

## Owner credentials required

| Integration | Where | Status |
|-------------|-------|--------|
| IndexNow key | SEO → Live Indexing | Optional until set |
| GSC meta token | Integrations | Meta-only until OAuth |
| GSC OAuth refresh token | Integrations | Required for performance/inspect |
| Bing API key | Integrations | Required for Bing API |
| DataForSEO login/password | Integrations | Required for keywords/competitors |
