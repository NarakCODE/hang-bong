# HangBong Production Cutover Runbook (Northflank -> Dokploy VPS)

> **Architecture**: `apps/web` stays on Vercel. `apps/api`, `apps/worker`, `postgres:17`, and `redis:7` run on one 4 GB VPS via Dokploy (`deploy/docker-compose.prod.yml`). Media stays on Cloudflare R2 (`S3_*`). Public API URL is `https://api.<mydomain>` (DNS-only, no Cloudflare proxy).

---

## 1. Pre-flight (1-2 days before cutover)

### 1.1 Install Dokploy on the VPS
```bash
ssh root@<VPS_IP>
curl -sSL https://dokploy.com/install.sh | sh
```
Open `http://<VPS_IP>:3000`, create the admin account, and lock down the VPS firewall (allow only `22`, `80`, `443`; close `3000` after binding Dokploy UI to a domain or SSH tunnel).

### 1.2 Check Traefik certresolver and SSE/WebSocket timeouts
Inspect `/etc/dokploy/traefik/traefik.yml` on the VPS:
```bash
cat /etc/dokploy/traefik/traefik.yml
```
1. **Certresolver**: confirm the ACME resolver name is `letsencrypt` (matching `traefik.http.routers.hangbong-api.tls.certresolver=letsencrypt` in `deploy/docker-compose.prod.yml`). If it has a different name, update the label in `deploy/docker-compose.prod.yml`.
2. **Long-lived SSE & WebSocket timeouts**: Traefik defaults `respondingTimeouts.idleTimeout` to `180s` (and some installs set `readTimeout`), which can drop idle SSE (`/api/v1/stores/:storeId/events`) or WebSocket (`/api/v1/ws`) streams. Ensure `entryPoints.websecure.transport.respondingTimeouts` is set to `0s` (disabled) in `/etc/dokploy/traefik/traefik.yml`:
```yaml
entryPoints:
  web:
    address: ":80"
  websecure:
    address: ":443"
    transport:
      respondingTimeouts:
        readTimeout: 0s
        writeTimeout: 0s
        idleTimeout: 0s
```
If you edited `traefik.yml`, reload Traefik from Dokploy UI (**Settings -> Traefik -> Reload**) or `docker restart dokploy-traefik`.

### 1.3 Create the Compose app in Dokploy
1. In Dokploy: **Projects -> Create Project -> Add Service -> Compose**.
2. Connect the Git repository and branch (`main`), and set **Compose Path** to:
   ```text
   deploy/docker-compose.prod.yml
   ```
   (The compose file uses `context: ..`, so Dokploy resolves the repo root automatically.)
3. **Do NOT** add a domain in Dokploy's Compose **Domains** tab for `api` — the Traefik router labels (including `flushinterval=-1ms` for SSE) are already declared in `deploy/docker-compose.prod.yml`.
4. Open the **Environment** tab, copy `deploy/.env.prod.example`, and fill in all values:
   - `MASTER_ENCRYPTION_KEY`: **MUST be copied verbatim from Northflank** (do not regenerate, or encrypted bot tokens, MFA secrets, PayWay keys, and digital stock will fail to decrypt).
   - `JWT_SECRET`: copy from Northflank to keep existing merchant sessions logged in, or generate with `openssl rand -hex 32`.
   - `POSTGRES_PASSWORD`: generate with `openssl rand -hex 24` and put the exact same value in `DATABASE_URL=postgres://hangbong:<POSTGRES_PASSWORD>@postgres:5432/hangbong`.
   - `METRICS_TOKEN`: generate with `openssl rand -hex 32`.
   - `DATABASE_SSL_CA=` and `DATABASE_SSL_REJECT_UNAUTHORIZED=` — leave **blank** (setting `false` turns SSL on without verification and breaks non-TLS internal Postgres).
   - `REDIS_URL=redis://redis:6379`, `REDIS_TLS_CA=`, `REDIS_TLS_REJECT_UNAUTHORIZED=` — leave TLS vars **blank**.
   - `API_DOMAIN=api.<mydomain>` and `API_PUBLIC_URL=https://api.<mydomain>`.
   - Copy R2 (`S3_*`), `BAKONG_API_TOKEN`, `RESEND_API_KEY`, OAuth (`GOOGLE_*`, `TELEGRAM_*`), and `TELEGRAM_NOTIFY_*` from Northflank.

---

## 2. DNS (at least 24 hours before cutover)

1. In your DNS provider (Cloudflare or registrar), create an `A` record:
   - **Name**: `api` (`api.<mydomain>`)
   - **Target**: `<VPS_IP>`
   - **TTL**: `60` seconds
   - **Proxy status**: **DNS only (grey cloud)** — no Cloudflare orange-cloud proxy, so Traefik terminates TLS directly and Fastify `trustProxy` hop count stays `1`.
2. Verify propagation:
   ```bash
   dig +short A api.<mydomain>
   ```

---

## 3. First Deploy (empty DB verification)

1. Click **Deploy** in Dokploy.
2. Confirm `migrate` runs `node /app/packages/db/dist/migrate.js` and exits `0`, and `postgres`, `redis`, `api`, and `worker` all report `healthy`.
3. Verify TLS + endpoints over public HTTPS:
   ```bash
   curl -fsS https://api.<mydomain>/health && echo
   curl -fsS https://api.<mydomain>/ready && echo
   ```
   Expected `/ready`: `{"data":{"ok":true,"service":"hangbong-api","checks":{"db":"ok","redis":"ok","realtimeSubscriber":"ok"}}}`.
4. Check worker `/ready` from the VPS:
   ```bash
   WORKER_CID=$(docker ps --filter "label=com.docker.compose.service=worker" -q | head -n1)
   docker exec "$WORKER_CID" node -e "fetch('http://127.0.0.1:4001/ready').then(r=>r.text()).then(console.log)"
   ```

---

## 4. Data Migration (short maintenance window)

> Plan for ~5–15 minutes of API downtime depending on DB size.

### 4.1 Freeze writes on Northflank
1. In Northflank, **pause / scale to 0** the **worker** service first (wait ~15s for in-flight BullMQ jobs to finish).
2. Next, **pause / scale to 0** the **api** service so no new DB writes occur.

### 4.2 Dump production Postgres from Northflank
Run from a machine with `pg_dump` (PostgreSQL 17 client) and network access to the Northflank DB:
```bash
export OLD_DATABASE_URL="postgres://<user>:<pass>@<northflank-host>:<port>/<db>?sslmode=require"
pg_dump "$OLD_DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --verbose \
  --file=hangbong-cutover.dump
```
Copy the dump to the VPS:
```bash
scp hangbong-cutover.dump root@<VPS_IP>:/root/hangbong-cutover.dump
```

### 4.3 Restore into VPS Postgres
On the VPS, stop `api` and `worker` briefly so nothing holds connections during restore, restore into the `postgres` container, then restart the stack:
```bash
ssh root@<VPS_IP>

PG_CID=$(docker ps --filter "label=com.docker.compose.service=postgres" -q | head -n1)
API_CID=$(docker ps --filter "label=com.docker.compose.service=api" -q | head -n1)
WORKER_CID=$(docker ps --filter "label=com.docker.compose.service=worker" -q | head -n1)

docker stop "$API_CID" "$WORKER_CID"

docker exec -i "$PG_CID" pg_restore \
  --username=hangbong \
  --dbname=hangbong \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  < /root/hangbong-cutover.dump

docker start "$API_CID" "$WORKER_CID"
```
(Alternatively, click **Redeploy** in Dokploy so `migrate` runs idempotently on top of the restored DB before starting `api` and `worker`.)

### 4.4 Verify row counts and audit trigger
Run on the VPS:
```bash
docker exec -i "$PG_CID" psql -U hangbong -d hangbong <<'SQL'
SELECT 'stores'    AS tbl, count(*) FROM stores
UNION ALL
SELECT 'orders'    AS tbl, count(*) FROM orders
UNION ALL
SELECT 'products'  AS tbl, count(*) FROM products
UNION ALL
SELECT 'customers' AS tbl, count(*) FROM customers;

SELECT tgname, tgrelid::regclass AS table_name, tgenabled
FROM pg_trigger
WHERE tgname = 'platform_audit_logs_no_mutation'
  AND NOT tgisinternal;
SQL
```
Compare the 4 row counts against `OLD_DATABASE_URL` and confirm `platform_audit_logs_no_mutation` is returned with `tgenabled = 'O'`.

### 4.5 Redis — safe to start empty
Based on the codebase (`apps/api/src`, `apps/worker/src`), **nothing in Redis requires migration**:
- **BullMQ repeatable/polling queues** (`reservation-expiry`, `khqr-poller`, `payway-reconcile`, `daily-ops-summary`) are re-registered automatically when `apps/worker` boots and read durable state from Postgres.
- **`telegram-outbound` queue**: pausing the Northflank worker after draining in-flight jobs (and having `api` paused) leaves no pending outbound jobs; any durable outbox items live in Postgres.
- **Ephemeral keys**: public catalog cache, RBAC permission cache (`60s` TTL), HTTP idempotency keys, OAuth PKCE/state tokens, password-reset/signup OTPs, owner-link tokens, bot conversation FSM state, Telegram file_id cache, and SSE/WS pub/sub streams (`realtime-publish.ts` / `ws-hub.ts`) are all transient and rebuild automatically. Connected browsers receive `inbox.resync_required` and refetch from Postgres.

---

## 5. Switch Traffic

### 5.1 Vercel (`apps/web`)
1. In Vercel -> Project Settings -> Environment Variables (Production), update:
   - `API_PUBLIC_URL=https://api.<mydomain>`
   - `NEXT_PUBLIC_SSE_ORIGIN=https://api.<mydomain>`
2. Trigger a production **Redeploy** of `apps/web` (required so `NEXT_PUBLIC_SSE_ORIGIN` is baked into the client bundle).

### 5.2 API & OAuth redirect URIs
1. Verify these vars in Dokploy match your production domains:
   - `CORS_ORIGIN=https://<web-domain>`
   - `MINI_APP_BASE_URL=https://<web-domain>`
   - `GOOGLE_REDIRECT_URI=https://<web-domain>/api/auth/google/callback`
   - `TELEGRAM_REDIRECT_URI=https://<web-domain>/api/auth/telegram/callback`
2. Because Google and Telegram OAuth callbacks land on `apps/web` (`https://<web-domain>/api/auth/...`) and `apps/web` stays on Vercel, Google Cloud Console and Telegram OAuth settings only need updating if your **web** domain changed (or if you previously pointed them at the API domain).

### 5.3 ABA PayWay callback URL
- In code (`apps/api/src/modules/finance/routes.ts`), HangBong receives ABA PayWay server-to-server callbacks at:
  ```text
  POST https://api.<mydomain>/api/v1/webhooks/aba-payway
  ```
- `return_url` / `cancel_url` are sent per checkout from the storefront, whereas the **server pushback/callback URL is configured in the ABA PayWay merchant portal** (per PayWay merchant account, or via ABA support).
- For every store using production ABA PayWay, update the callback/pushback URL in the ABA PayWay merchant dashboard to `https://api.<mydomain>/api/v1/webhooks/aba-payway`. (As a safety net, the worker's `payway-reconcile` job also polls PayWay for pending transactions.)

---

## 6. Resync Telegram Webhooks

Use [scripts/ops/resync-telegram-webhooks.mjs](../scripts/ops/resync-telegram-webhooks.mjs), which paginates `GET /api/v1/admin/stores` and calls the existing `POST /api/v1/admin/stores/:storeId/webhook/resync` endpoint (so Telegram `setWebhook` uses the new `API_PUBLIC_URL` and rotates `webhookSecretHash` in Postgres).

Obtain a super-admin Bearer JWT (`ADMIN_TOKEN`) by logging into `/admin` (or `POST https://api.<mydomain>/api/v1/auth/login`), then:

```bash
# 1. Dry run first
API_PUBLIC_URL=https://api.<mydomain> \
ADMIN_TOKEN="<super-admin-jwt>" \
node scripts/ops/resync-telegram-webhooks.mjs --dry-run

# 2. Execute resync for all connected non-suspended stores
API_PUBLIC_URL=https://api.<mydomain> \
ADMIN_TOKEN="<super-admin-jwt>" \
node scripts/ops/resync-telegram-webhooks.mjs
```
Confirm `0 failed` in the output.

---

## 7. Post-Cutover Smoke Test Checklist

- [ ] **Auth**: Sign in with Google OAuth and Telegram OAuth on `https://<web-domain>`.
- [ ] **Telegram DM**: Send a message to a connected store bot -> arrives in merchant Inbox; reply from Inbox -> arrives in Telegram.
- [ ] **Live SSE / WS**: Open merchant Inbox in two tabs (or send a bot message while watching DevTools Network tab) -> confirm `https://api.<mydomain>/api/v1/stores/.../events` stays open and streams live updates without buffering, and `/api/v1/ws` upgrades cleanly (`101 Switching Protocols`).
- [ ] **Media upload**: Upload a product image -> stored in Cloudflare R2 and renders via `https://api.<mydomain>/media/...` (or `S3_PUBLIC_BASE_URL`).
- [ ] **Create order**: Place an order from the Mini App storefront (`/s/<slug>`).
- [ ] **Payments**: Run a small KHQR or ABA PayWay test payment -> confirm status transitions to `paid` via webhook or worker polling.
- [ ] **Worker daily-ops alert**: Check worker logs (`docker logs "$WORKER_CID" --tail 100`) for queue startup with no Redis/DB errors, and verify the next scheduled `DAILY_OPS_CRON` Telegram alert arrives in `TELEGRAM_NOTIFY_CHAT_ID`.

---

## 8. Rollback Plan (< 10 minutes)

> **Warning**: Any orders, messages, or store changes written to the VPS Postgres after cutover will **not** exist in the Northflank DB and will be lost on rollback (unless manually reconciled from a VPS dump).

1. **Vercel**: Revert `API_PUBLIC_URL` and `NEXT_PUBLIC_SSE_ORIGIN` back to the old Northflank API URL and trigger a production **Redeploy**.
2. **Northflank**: Resume / scale back up the Northflank **api** and **worker** services and confirm `/ready` returns `200`.
3. **Telegram webhooks**: Re-run the resync script against the old Northflank API URL so Telegram sends updates back to Northflank:
   ```bash
   API_PUBLIC_URL=https://<old-northflank-api-url> \
   ADMIN_TOKEN="<super-admin-jwt>" \
   node scripts/ops/resync-telegram-webhooks.mjs
   ```
4. **ABA PayWay**: If you already switched any PayWay merchant pushback URLs to `https://api.<mydomain>/api/v1/webhooks/aba-payway`, switch them back to the Northflank URL.
5. **VPS**: Stop `api` and `worker` on Dokploy so the VPS worker does not poll Bakong/PayWay against stale data.

---

## 9. Automated Daily Backups to Cloudflare R2 (7-day retention)

### Option A: Dokploy built-in Backups (recommended)
1. In Dokploy: **Settings -> S3 Destinations -> Add S3 Destination**:
   - **Endpoint**: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`
   - **Region**: `auto`
   - **Bucket**: `<your-backup-bucket>` (prefer a dedicated R2 bucket separate from public media)
   - **Access Key / Secret Key**: R2 API token with Object Read & Write on the backup bucket.
2. In your Compose app -> **Backups -> Add Backup**:
   - **Database Type**: PostgreSQL
   - **Service / Container**: `postgres`
   - **Database**: `hangbong`, **User**: `hangbong`
   - **Schedule**: `0 3 * * *` (03:00 daily)
   - **Prefix**: `hangbong-pg/`
   - **Keep Latest**: `7` (7-day retention)
3. Click **Run Manually** once and confirm a `.sql.gz` / `.dump` file appears in R2.

### Tested restore command (from an R2 backup file)
Test restoring into a scratch database (never overwrite production blind):
```bash
# Download backup from R2 (using rclone or aws cli configured for R2)
aws s3 cp s3://<backup-bucket>/hangbong-pg/<backup-file> /tmp/restore-test.dump \
  --endpoint-url https://<ACCOUNT_ID>.r2.cloudflarestorage.com

PG_CID=$(docker ps --filter "label=com.docker.compose.service=postgres" -q | head -n1)
docker exec -i "$PG_CID" psql -U hangbong -d postgres -c "DROP DATABASE IF EXISTS hangbong_restore_test; CREATE DATABASE hangbong_restore_test;"

# If custom-format dump (.dump):
docker exec -i "$PG_CID" pg_restore -U hangbong -d hangbong_restore_test --no-owner --no-privileges < /tmp/restore-test.dump
# (If Dokploy saved gzipped plain SQL .sql.gz instead, use:
#  gunzip -c /tmp/restore-test.sql.gz | docker exec -i "$PG_CID" psql -U hangbong -d hangbong_restore_test)

docker exec -i "$PG_CID" psql -U hangbong -d hangbong_restore_test -c "SELECT count(*) FROM stores; SELECT count(*) FROM orders;"
docker exec -i "$PG_CID" psql -U hangbong -d postgres -c "DROP DATABASE hangbong_restore_test;"
rm -f /tmp/restore-test.dump
```

---

## 10. Decommission Northflank

Wait **7 full days** after cutover with:
- Zero unexplained 5xx spikes or OOM kills (`docker stats` / Dokploy metrics within 4 GB VPS headroom)
- At least 7 successful daily R2 backups (and 1 verified test restore)
- Clean daily-ops worker alerts and PayWay/KHQR settlements

Then:
1. Take one final archival `pg_dump` of the paused Northflank DB and store it in R2.
2. Delete the Northflank `api`, `worker`, `postgres`, and `redis` services.
3. Remove the temporary `/root/hangbong-cutover.dump` file from the VPS (`shred -u /root/hangbong-cutover.dump` or `rm -f`).
