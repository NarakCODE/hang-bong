# HangBong $0/Month Pre-Production Deployment Guide

Free-tier architecture (from `ripienaar/free-for-dev`):
- **Web (`apps/web`)**: Vercel Hobby (Root Directory: `apps/web`, config in `apps/web/vercel.json`)
- **API (`apps/api`)**: Northflank Free Service #1 (`Dockerfile.api`, HTTP port `4000`, healthcheck `/health`)
- **Worker (`apps/worker`)**: Northflank Free Service #2 (`Dockerfile.worker`, HTTP port `4001`, healthcheck `/health`)
- **PostgreSQL 17**: Aiven Free PostgreSQL (1 GB RAM / 1 GB storage) *or* Neon Free (0.5 GB, scales to zero)
- **Redis / Valkey (BullMQ)**: Aiven Free Valkey (1 GB RAM / 1 GB storage, no per-command limit) *or* Layerbase Free Valkey
- **Media Storage (S3)**: Tigris Free (5 GB, zero egress, no credit card) *or* Cloudflare R2 Free (10 GB, zero egress)

> Why **Aiven Valkey** instead of Upstash for BullMQ: BullMQ workers continuously poll Redis, which can burn through Upstash's 500K monthly command cap if left running 24/7. Aiven Valkey has no per-command meter.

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

## 2. Provision Free Data & Storage Services

### A. PostgreSQL (Aiven or Neon)
- **Aiven Free PostgreSQL** (https://aiven.io/):
  1. Create a Free PostgreSQL service and copy its Service URI (`postgres://...`) into `DATABASE_URL`.
  2. Download the Aiven CA Certificate (`ca.pem`) and base64-encode it for verified TLS:
     ```bash
     base64 -i ca.pem | tr -d '\n'
     ```
     Put that string in `DATABASE_SSL_CA` (works on both API and Worker).
     *(Alternatively, for quick non-prod smoke tests only, set `DATABASE_SSL_REJECT_UNAUTHORIZED=false`.)*
- **Alternative — Neon Free** (https://neon.com):
  1. Create a project and copy the pooled or direct `postgresql://...?sslmode=require` URL into `DATABASE_URL`.
  2. No custom `DATABASE_SSL_CA` needed (Neon uses a public root CA).

### B. Valkey / Redis (Aiven)
1. In the same Aiven project, create a Free **Valkey** service.
2. Copy its Service URI (`rediss://default:<password>@<host>:<port>`) into `REDIS_URL`.
3. If Aiven uses your project's custom CA on Valkey, set `REDIS_TLS_CA` to the same base64-encoded `ca.pem` (or `REDIS_TLS_REJECT_UNAUTHORIZED=false` for quick pre-prod testing).

### C. Object Storage (Cloudflare R2 — Recommended, or Tigris)
- **Cloudflare R2** (https://dash.cloudflare.com/ -> **R2 Object Storage**, 10 GB/month free, zero egress):
  1. Create a bucket named `hangbong-preprod-media` (location: Automatic / APAC).
  2. In **R2 Object Storage -> Manage R2 API Tokens -> Create API token**, create a token with **Object Read & Write** permission scoped to `hangbong-preprod-media` *(do **not** select "Object Read only", or `PutObject` uploads will fail with `403 AccessDenied`)*.
  3. Copy the S3 credentials into `.env.preprod` and Northflank `hangbong-api`:
     - `S3_ENDPOINT=https://<cloudflare-account-id>.r2.cloudflarestorage.com`
     - `S3_REGION=auto`
     - `S3_BUCKET=hangbong-preprod-media`
     - `S3_ACCESS_KEY_ID=<r2-access-key-id>`
     - `S3_SECRET_ACCESS_KEY=<r2-secret-access-key>`
  4. **Public delivery choice (`S3_PUBLIC_BASE_URL`)**:
     - **Option 1 (Recommended for pre-prod/prod):** Enable **Public Development URL (`r2.dev`)** or attach a custom domain under `hangbong-preprod-media -> Settings -> Public Access`, then set `S3_PUBLIC_BASE_URL=https://pub-<id>.r2.dev` *(or `https://media-preprod.<your-domain>`, no trailing slash)*. Browsers and Telegram fetch images directly from Cloudflare edge instead of streaming through Northflank API and Vercel.
     - **Option 2 (Private bucket via API proxy):** Leave `S3_PUBLIC_BASE_URL=` blank. `hangbong-api` serves R2 objects at `${API_PUBLIC_URL}/media/*` and `apps/web` proxies them at `/api/media/*`.
  5. Verify read, write, delete, and optional `S3_PUBLIC_BASE_URL` before deploying:
     ```bash
     node scripts/verify-r2.mjs --env .env.preprod
     ```
- **Alternative — Tigris** (https://www.tigrisdata.com/ — no credit card required):
  - Same `S3_*` variables with `S3_ENDPOINT=https://t3.storage.dev`, `S3_REGION=auto`, and Editor credentials on your bucket.

---

## 3. Deploy API & Worker on Northflank (Free Tier: 2 Services)

Create one Northflank project (e.g. `hangbong-preprod`) linked to your GitHub repo.

### Service 1: `hangbong-api` (Combined Build + Deploy)
- **Build type**: Dockerfile
- **Dockerfile path**: `/Dockerfile.api`
- **Build context**: `/`
- **Networking**: Expose HTTP port `4000` publicly (HTTPS domain auto-provisioned, e.g. `https://p01--hangbong-api--xxxx.code.run`)
- **Health check**: HTTP `GET /health` on port `4000` (initial delay `30s` to allow first-boot migrations + seed)
- **Environment variables**:
  - `NODE_ENV=production`
  - `LOG_LEVEL=info`
  - `PORT=4000`
  - `DATABASE_URL=<postgres-uri>`
  - `DATABASE_SSL_CA=<base64-aiven-ca-if-using-aiven>`
  - `DATABASE_POOL_MAX=5` *(recommended on 1 GB Aiven Free PG with 17 non-superuser slots)*
  - `REDIS_URL=<rediss-valkey-uri>`
  - `REDIS_TLS_CA=<base64-aiven-ca-if-using-aiven>`
  - `MASTER_ENCRYPTION_KEY=<generated-64-hex>`
  - `JWT_SECRET=<generated-96-hex>`
  - `API_PUBLIC_URL=https://<your-northflank-api-domain>`
  - `MINI_APP_BASE_URL=https://<your-vercel-web-domain>`
  - `CORS_ORIGIN=https://<your-vercel-web-domain>`
  - `GOOGLE_CLIENT_ID=<google-oauth-client-id>`
  - `GOOGLE_CLIENT_SECRET=<google-oauth-client-secret>`
  - `GOOGLE_REDIRECT_URI=https://<your-vercel-web-domain>/api/auth/google/callback` *(supports comma-separated exact URIs)*
  - `S3_ENDPOINT=<tigris-or-r2-endpoint>`
  - `S3_REGION=auto`
  - `S3_BUCKET=<bucket-name>`
  - `S3_ACCESS_KEY_ID=<key-id>`
  - `S3_SECRET_ACCESS_KEY=<secret-key>`
  - `S3_PUBLIC_BASE_URL=<optional-public-base-url>`
  - `RESEND_API_KEY=<resend-api-key>`
  - `EMAIL_FROM=HangBong <onboarding@resend.dev>` *(or your verified sender domain)*
  - `EMAIL_REPLY_TO=<optional-support-email>`
  - `GEMINI_API_KEY=<gemini-api-key>` *(optional; enables Inbox AI auto-reply & draft generation)*
  - `SEED_ON_BOOT=true` *(idempotent; switch to `false` after first successful boot)*
  - `SEED_SUPER_ADMIN_EMAIL=<your-admin-email>`
  - `SEED_SUPER_ADMIN_PASSWORD=<strong-password>`
  - `SEED_SUPER_ADMIN_TOTP_SECRET=<base32-totp-secret>`
  - `SEED_OWNER_EMAIL=<your-owner-email>`
  - `SEED_OWNER_PASSWORD=<strong-password>`
  - `SEED_WEBHOOK_SECRET=<generated-64-hex>`

### Service 2: `hangbong-worker` (Combined Build + Deploy)
- **Build type**: Dockerfile
- **Dockerfile path**: `/Dockerfile.worker`
- **Build context**: `/`
- **Networking**: Internal/private port `4001` (no public domain needed)
- **Health check**: HTTP `GET /health` on port `4001`
- **Environment variables**:
  - `NODE_ENV=production`
  - `WORKER_HEALTH_PORT=4001`
  - `DATABASE_URL=<same-postgres-uri>`
  - `DATABASE_SSL_CA=<same-if-using-aiven>`
  - `DATABASE_POOL_MAX=3` *(keeps API + Worker well below Aiven Free memory & connection limits)*
  - `REDIS_URL=<same-rediss-valkey-uri>`
  - `REDIS_TLS_CA=<same-if-using-aiven>`
  - `MASTER_ENCRYPTION_KEY=<same-64-hex-as-api>`
  - `TELEGRAM_NOTIFY_BOT_TOKEN=<optional-ops-alert-bot-token>`
  - `TELEGRAM_NOTIFY_CHAT_ID=<optional-ops-alert-chat-id>`
  - `DAILY_OPS_TZ=Asia/Phnom_Penh` *(optional, defaults to `Asia/Phnom_Penh`)*

---

## 4. Deploy Web on Vercel (Hobby Free Tier)

1. Push this repo to GitHub and import it in Vercel (or run `vercel link` inside `apps/web`).
2. In **Project Settings -> Build and Deployment**, set **Root Directory** to `apps/web` (required—`vercel.json` does not set `rootDirectory`).
3. Add Environment Variable (Preview & Production):
   - `API_PUBLIC_URL=https://<your-northflank-api-domain>`
4. Deploy (`vercel` for preview or `vercel --prod` for the pre-prod alias).
5. Copy the resulting `https://<project>.vercel.app` URL into Northflank `hangbong-api`'s `MINI_APP_BASE_URL` and `CORS_ORIGIN`, then restart `hangbong-api`.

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
   - Northflank `hangbong-api`: set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI=https://<your-vercel-web-domain>/api/auth/google/callback` *(supports comma-separated exact URIs when sharing one backend across multiple stable domains)*
   - Vercel `apps/web` does **not** need `GOOGLE_CLIENT_SECRET`; it proxies OAuth start/callback requests to `API_PUBLIC_URL`.

---

## 5. Pre-Production Smoke Checklist

1. `curl -sf https://<northflank-api-domain>/health` -> `{"data":{"ok":true,"service":"hangbong-api"}}`.
2. `curl -sf https://<northflank-api-domain>/api/v1/auth/providers` -> `{"data":{"google":true}}`.
3. Northflank `hangbong-worker` logs show `{"scope":"worker","event":"listening","port":4001,...}` with zero TLS/Redis/DB errors.
4. Open `https://<vercel-web-domain>/login`, confirm "Continue with Google" renders and signs in cleanly, or sign in as `SEED_OWNER_EMAIL` -> redirects to `/dashboard` and loads `Roast & Co. Coffee`.
5. Open `https://<vercel-web-domain>/s/roastco` -> renders public storefront and seeded products.
6. Upload a product image in `/dashboard/products` -> confirm it persists in Tigris/R2 and reloads cleanly.
7. Set `SEED_ON_BOOT=false` on `hangbong-api` once initial seed is verified.
