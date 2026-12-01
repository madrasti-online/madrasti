# Madrasti soft-launch checklist

Do **not** point the main domain until this list is green. Prefer `staging.madrasti.online` first.

## 1. Server
- [ ] MariaDB + Redis running
- [ ] API systemd/docker with `apps/api/.env` from `.env.production.example`
- [ ] Hub built (`npm run build`) and served
- [ ] Classroom web (`apps/web`) on `/classroom` or subdomain
- [ ] Nginx config from `infra/nginx/madrasti.online.conf`
- [ ] TLS via certbot (`https://`)

## 2. Secrets & admin
- [ ] Strong `JWT_SECRET`
- [ ] `ENVIRONMENT=production` and `ALLOW_SIMULATE_PAYMENTS=false`
- [ ] Sign in as platform admin
- [ ] **Platform settings**: Stripe and/or PayPal (+ bank wire if needed) → **Test** buttons OK
- [ ] **SEO**: IndexNow key, GA4 optional → **Ping IndexNow**
- [ ] Confirm `https://madrasti.online/robots.txt` and `/sitemap.xml` work
- [ ] Confirm `https://madrasti.online/{indexnow-key}.txt` returns the key

## 3. Auth
- [ ] Email/password works against production DB
- [ ] Demo login panel hidden (`VITE_ALLOW_DEMO_LOGIN=false`)
- [ ] Optional: enable Google/Facebook/Apple + Test buttons + console redirect URIs

## 4. Content
- [ ] Import/claim real schools & tutors (demo-`slug` listings are hidden in production)
- [ ] Featured listings set for homepage quality
- [ ] Smoke: school join QR, parent fees, marketplace checkout (sandbox or live)

## 5. Readiness API
```bash
# as admin JWT
curl -H "Authorization: Bearer $TOKEN" https://madrasti.online/api/v1/admin/settings/readiness
```
`ready_for_soft_launch` should be `true`.

## 6. Cutover
- [ ] DNS A/AAAA → server
- [ ] Search Console property + sitemap submit
- [ ] Monitor `/health` and error logs for 24h
