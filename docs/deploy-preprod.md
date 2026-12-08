# HangBong Lean Pre-Production Deployment Guide

Low-cost pre-production / staging architecture:
- **Web (`apps/web`)**: Vercel Hobby (`$0`, Root Directory: `apps/web`, config in `apps/web/vercel.json`)
- **Backend & Data (1 small VPS via Docker Compose)**:
  - **Compose stack**: [deploy/docker-compose.ghcr.yml](../deploy/docker-compose.ghcr.yml) + [deploy/Caddyfile](../deploy/Caddyfile) (or [deploy/docker-compose.prod.yml](../deploy/docker-compose.prod.yml) on Dokploy)
  - **PostgreSQL 17**: `postgres:17-alpine` container (`512M` memory limit, persistent volume `hangbong_postgres`)
  - **Redis 7 (BullMQ & SSE/WS)**: `redis:7-alpine` container (`256M` memory limit, `--appendonly yes`, persistent volume `hangbong_redis`)
  - **API (`apps/api`)**: `api` container on internal `:4000`, proxied over HTTPS by Caddy/Traefik (`flush_interval -1` for SSE)
  - **Worker (`apps/worker`)**: `worker` container on internal `:4001`, healthcheck `/ready`
- **Media Storage (S3)**: Cloudflare R2 Free (`10 GB`, zero egress) *or* Tigris Free (`5 GB`, zero egress)

> Why local Docker `redis:7` instead of serverless Redis (Upstash): BullMQ workers continuously poll Redis, which quickly burns through per-command request caps. Running `redis:7` on the same VPS keeps latency `<1ms` with zero per-command billing.

---

## 1. Generate Fresh Pre-Production Secrets

Never reuse `.env.example` secrets in a shared environment:

```bash
# MASTER_ENCRYPTION_KEY (32 bytes = 64 hex chars)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# JWT_SECRET (48 bytes = 96 hex chars)
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# SEED_WEBHOOK_SECRET (32 bytes = 64 hex chars)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 2. Provision Media Storage (Cloudflare R2 or Tigris)

- **Cloudflare R2** (https://dash.cloudflare.com/ -> **R2 Object Storage**, 10 GB/month free, zero egress):
  1. Create a bucket named `hangbong-preprod-media` (location: Automatic / APAC).
  2. In **R2 Object Storage -> Manage R2 API Tokens -> Create API token**, create a token with **Object Read & Write** permission scoped to `hangbong-preprod-media` *(do **not** select "Object Read only", or `PutObject` uploads will fail with `403 AccessDenied`)*.
  3. Set the S3 credentials in your VPS `/opt/hangbong/.env` (or `.env.preprod` for local checks):
     - `S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com`
     - `S3_REGION=auto`
     - `S3_BUCKET=hangbong-preprod-media`
     - `S3_ACCESS_KEY_ID=<r2-access-key-id>`
     - `S3_SECRET_ACCESS_KEY=<r2-secret-access-key>`
  4. **Public delivery choice (`S3_PUBLIC_BASE_URL`)**:
     - **Option 1 (Recommended):** Enable **Public Development URL (`r2.dev`)** or attach a custom domain under `hangbong-preprod-media -> Settings -> Public Access`, then set `S3_PUBLIC_BASE_URL=https://pub-<id>.r2.dev` *(or `https://media-preprod.<your-domain>`, no trailing slash)* so browsers and Telegram fetch images directly from Cloudflare edge.
     - **Option 2 (Private bucket via API proxy):** Leave `S3_PUBLIC_BASE_URL=` blank. `hangbong-api` serves R2 objects at `${API_PUBLIC_URL}/media/*` and `apps/web` proxies them at `/api/media/*`.
  5. Verify read, write, delete, and optional `S3_PUBLIC_BASE_URL` before deploying:
     ```bash
     node scripts/verify-r2.mjs --env .env.preprod
     ```
- **Alternative — Tigris** (https://www.tigrisdata.com/):
  - Same `S3_*` variables with `S3_ENDPOINT=https://t3.storage.dev`, `S3_REGION=auto`, and Editor credentials on your bucket.

---

## 3. Deploy API, Worker, Postgres & Redis on VPS

On your VPS (see [deploy/CUTOVER.md](../deploy/CUTOVER.md) for full Dokploy setup, or use GitHub Actions `deploy-vps` with `deploy/docker-compose.ghcr.yml` + `deploy/Caddyfile`):

1. Point DNS `A` record `api-preprod.<your-domain>` (or `api.<your-domain>`) to your VPS IP (DNS-only / grey cloud if using Caddy or Traefik ACME).
2. Create `/opt/hangbong/.env` from `deploy/.env.prod.example`:
   - `NODE_ENV=production`
   - `APP_ENV=staging` (or `production`)
   - `API_DOMAIN=api-preprod.<your-domain>`
   - `API_PUBLIC_URL=https://api-preprod.<your-domain>`
   - `MINI_APP_BASE_URL=https://<your-vercel-web-domain>`
   - `CORS_ORIGIN=https://<your-vercel-web-domain>`
   - `DATABASE_URL=postgres://hangbong:<POSTGRES_PASSWORD>@postgres:5432/hangbong`
   - `DATABASE_SSL_CA=` and `DATABASE_SSL_REJECT_UNAUTHORIZED=` *(leave blank for internal Docker Postgres)*
   - `DATABASE_POOL_MAX=10` on `api` and `5` on `worker` (already defaulted in Compose)
   - `REDIS_URL=redis://redis:6379`, `REDIS_TLS_CA=`, `REDIS_TLS_REJECT_UNAUTHORIZED=` *(leave blank for internal Docker Redis)*
   - `MASTER_ENCRYPTION_KEY`, `JWT_SECRET`, `METRICS_TOKEN`
   - `S3_*`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REDIRECT_TO` (for sandbox OTP routing in pre-prod), `BAKONG_API_TOKEN`, OAuth credentials, and `GEMINI_API_KEY` (optional)
   - `SEED_ON_BOOT=true` on first boot only (switch to `false` after initial seed)
3. Start the stack (or let GitHub Actions `deploy-vps` deploy it):
   ```bash
   docker compose up -d
   ```
   Compose runs `provision-roles` -> `migrate` -> `postgres` + `redis` -> `api` (`:4000`) + `worker` (`:4001`) + `caddy`.

---

## 4. Deploy Web on Vercel (Hobby Free Tier)

1. Push this repo to GitHub and import it in Vercel (or run `vercel link` inside `apps/web`).
2. In **Project Settings -> Build and Deployment**, set **Root Directory** to `apps/web` (`apps/web/vercel.json` drives monorepo install & build).
3. Add Environment Variables (Preview & Production):
   - `API_PUBLIC_URL=https://api-preprod.<your-domain>`
   - `NEXT_PUBLIC_SSE_ORIGIN=https://api-preprod.<your-domain>` *(optional; enables direct browser SSE without Vercel proxy timeouts)*
4. Deploy (`vercel` for preview or via `.github/workflows/deploy-staging.yml` / `deploy-production.yml`).
5. Ensure `MINI_APP_BASE_URL` and `CORS_ORIGIN` in the VPS `/opt/hangbong/.env` match your Vercel domain, then recreate `api`.

---

## 4b. Configure Google OAuth (Development & Pre-Production)

In **Google Cloud Console -> APIs & Services -> Credentials -> Create OAuth client ID (Web application)**:

1. **Authorized JavaScript origins**:
   - Development: `http://localhost:3000` (and `http://127.0.0.1:3000` if opening via loopback IP)
   - Pre-production: `https://<your-vercel-web-domain>`
2. **Authorized redirect URIs** *(Google OAuth requires exact URIs; wildcard `*.vercel.app` patterns are not supported)*:
   - Development: `http://localhost:3000/api/auth/google/callback`
   - Pre-production: `https://<your-vercel-web-domain>/api/auth/google/callback`
3. Environment variables:
   - Local `.env`: set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback`
   - VPS `api` `.env`: set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://<your-vercel-web-domain>/api/auth/google/callback` *(supports comma-separated exact URIs when sharing one backend across multiple stable domains)*
   - Vercel `apps/web` does **not** need `GOOGLE_CLIENT_SECRET`; it proxies OAuth start/callback requests to `API_PUBLIC_URL`.

---

## 5. Pre-Production Smoke Checklist

1. `curl -sf https://api-preprod.<your-domain>/health` -> `{"data":{"ok":true,"service":"hangbong-api"}}`.
2. `curl -sf https://api-preprod.<your-domain>/ready` -> `{"data":{"ok":true,"service":"hangbong-api","checks":{"db":"ok","redis":"ok","realtimeSubscriber":"ok"}}}`.
3. `curl -sf https://api-preprod.<your-domain>/api/v1/auth/providers` -> `{"data":{"google":true}}`.
4. `docker compose logs worker --tail 50` shows `{"scope":"worker","event":"listening","port":4001,...}` with zero Redis/DB errors.
5. Open `https://<vercel-web-domain>/login`, confirm "Continue with Google" renders and signs in cleanly, or sign in as `SEED_OWNER_EMAIL` -> redirects to `/dashboard` and loads `Roast & Co. Coffee`.
6. Open `https://<vercel-web-domain>/s/roastco` -> renders public storefront and seeded products.
7. Upload a product image in `/dashboard/products` -> confirm it persists in R2/Tigris and reloads cleanly.
8. Set `SEED_ON_BOOT=false` in the VPS `.env` once initial seed is verified.
