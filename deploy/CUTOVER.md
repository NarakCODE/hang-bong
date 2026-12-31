# HangBong VPS Production Deployment & Operations Runbook (Dokploy / Compose + Vercel)

> **Architecture**: `apps/web` runs on Vercel. `apps/api`, `apps/worker`, `postgres:17`, and `redis:7` run on a single VPS via Dokploy (`deploy/docker-compose.prod.yml`) or GHCR Compose + Caddy (`deploy/docker-compose.ghcr.yml` + `deploy/Caddyfile`). Media is stored in Cloudflare R2 (`S3_*`). Public API URL is `https://api.<mydomain>` (DNS-only, no Cloudflare proxy).

---

## 1. VPS Setup (Dokploy + Traefik)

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
   - `MASTER_ENCRYPTION_KEY`: generate 32 bytes (`openssl rand -hex 32`) and keep constant across deploys (changing it breaks decryption of encrypted bot tokens, MFA secrets, PayWay keys, and digital stock).
   - `JWT_SECRET`: generate a strong random secret (`openssl rand -hex 32`) and keep constant across deploys to preserve active merchant sessions.
   - `POSTGRES_PASSWORD`: generate with `openssl rand -hex 24` and put the exact same value in `DATABASE_URL=postgres://hangbong:<POSTGRES_PASSWORD>@postgres:5432/hangbong`.
   - `METRICS_TOKEN`: generate with `openssl rand -hex 32`.
   - `DATABASE_SSL_CA=` and `DATABASE_SSL_REJECT_UNAUTHORIZED=` — leave **blank** (setting `false` turns SSL on without verification and breaks non-TLS internal Postgres).
   - `REDIS_URL=redis://redis:6379`, `REDIS_TLS_CA=`, `REDIS_TLS_REJECT_UNAUTHORIZED=` — leave TLS vars **blank**.
   - `API_DOMAIN=api.<mydomain>` and `API_PUBLIC_URL=https://api.<mydomain>`.
   - Fill R2 (`S3_*`), `BAKONG_API_TOKEN`, `RESEND_API_KEY`, OAuth (`GOOGLE_*`, `TELEGRAM_*`, `FACEBOOK_*`), and `TELEGRAM_NOTIFY_*`.

> **Alternative (GitHub Actions `deploy-vps` + Caddy)**: Instead of Dokploy, `.github/workflows/deploy-staging.yml` and `.github/workflows/deploy-production.yml` push immutable GHCR runtime images (`deploy/docker-compose.ghcr.yml` + `deploy/Caddyfile`) to `/opt/hangbong` over SSH when `VPS_HOST` and `VPS_SSH_KEY` are configured.

---

## 2. DNS

1. In your DNS provider (Cloudflare or registrar), create an `A` record:
   - **Name**: `api` (`api.<mydomain>`)
   - **Target**: `<VPS_IP>`
   - **TTL**: `60` seconds
   - **Proxy status**: **DNS only (grey cloud)** — no Cloudflare orange-cloud proxy, so Traefik/Caddy terminates TLS directly and Fastify `trustProxy` hop count stays `1`.
2. Verify propagation:
   ```bash
   dig +short A api.<mydomain>
   ```

---

## 3. Deploy & Verify Backend

1. Click **Deploy** in Dokploy (or run `docker compose up -d` in `/opt/hangbong`).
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

## 4. Configure Vercel (`apps/web`) & Callbacks

### 4.1 Vercel (`apps/web`)
1. In Vercel -> Project Settings -> Environment Variables (Production), set:
   - `API_PUBLIC_URL=https://api.<mydomain>`
   - `NEXT_PUBLIC_SSE_ORIGIN=https://api.<mydomain>`
2. Trigger a production **Redeploy** of `apps/web` (required so `NEXT_PUBLIC_SSE_ORIGIN` is baked into the client bundle).

### 4.2 API & OAuth redirect URIs
1. Verify these vars on the VPS match your production domains:
   - `CORS_ORIGIN=https://<web-domain>`
   - `MINI_APP_BASE_URL=https://<web-domain>`
   - `GOOGLE_REDIRECT_URI=https://<web-domain>/api/auth/google/callback`
   - `TELEGRAM_REDIRECT_URI=https://<web-domain>/api/auth/telegram/callback`
   - `FACEBOOK_REDIRECT_URI=https://<web-domain>/api/auth/facebook/callback`
2. Ensure Google Cloud Console, Telegram OAuth, and Meta for Developers redirect URIs match `https://<web-domain>/api/auth/...`.

### 4.3 ABA PayWay callback URL
- HangBong receives ABA PayWay server-to-server callbacks at:
  ```text
  POST https://api.<mydomain>/api/v1/webhooks/aba-payway
  ```
- Configure this callback/pushback URL in the ABA PayWay merchant dashboard for every production PayWay store. (As a safety net, the worker's `payway-reconcile` job also polls PayWay for pending transactions.)

### 4.4 Resync Telegram webhooks (if `API_PUBLIC_URL` changed)
Use [scripts/ops/resync-telegram-webhooks.mjs](../scripts/ops/resync-telegram-webhooks.mjs) with a super-admin Bearer JWT (`ADMIN_TOKEN`):

```bash
API_PUBLIC_URL=https://api.<mydomain> \
ADMIN_TOKEN="<super-admin-jwt>" \
node scripts/ops/resync-telegram-webhooks.mjs --dry-run

API_PUBLIC_URL=https://api.<mydomain> \
ADMIN_TOKEN="<super-admin-jwt>" \
node scripts/ops/resync-telegram-webhooks.mjs
```
Confirm `0 failed` in the output.

---

## 5. Post-Deploy Smoke Test Checklist

- [ ] **Auth**: Sign in with Google OAuth / Telegram OAuth / Facebook OAuth / email OTP on `https://<web-domain>`.
- [ ] **Telegram DM**: Send a message to a connected store bot -> arrives in merchant Inbox; reply from Inbox -> arrives in Telegram.
- [ ] **Live SSE / WS**: Open merchant Inbox in two tabs -> confirm `https://api.<mydomain>/api/v1/stores/.../events` stays open and streams live updates without buffering, and `/api/v1/ws` upgrades cleanly (`101 Switching Protocols`).
- [ ] **Media upload**: Upload a product image -> stored in Cloudflare R2 and renders via `https://api.<mydomain>/media/...` (or `S3_PUBLIC_BASE_URL`).
- [ ] **Create order**: Place an order from the Mini App storefront (`/s/<slug>`).
- [ ] **Payments**: Run a small KHQR or ABA PayWay test payment -> confirm status transitions to `paid` via webhook or worker polling.
- [ ] **Worker daily-ops alert**: Check worker logs (`docker logs "$WORKER_CID" --tail 100`) for queue startup with no Redis/DB errors, and verify `DAILY_OPS_CRON` Telegram alert arrives in `TELEGRAM_NOTIFY_CHAT_ID`.

---

## 6. Automated Daily Backups to Cloudflare R2 (7-day retention)

The production VPS runs the GHCR Compose stack in `/opt/hangbong`, not Dokploy, so backups come from [scripts/ops/backup-postgres.sh](../scripts/ops/backup-postgres.sh), started by cron on the VPS. Every run dumps the database, reads the dump back, uploads it, downloads it again to compare, and sends a Telegram alert (`TELEGRAM_NOTIFY_*` in `/opt/hangbong/.env`) if any step fails.

- **On the server**: the newest 7 dumps, in `/opt/hangbong/backups/daily`.
- **In R2**: one dump per weekday, `hangbong-pg/1-Mon.dump` to `hangbong-pg/7-Sun.dump`, each replaced a week later. Do **not** add a lifecycle rule that deletes by age: if backups ever stop, it would delete the last good ones.

### 6.1 Create the bucket
1. In Cloudflare R2, create a **private** bucket only for backups, separate from the media bucket. Leave public access and the `r2.dev` URL off, because dumps contain customer data.
2. Create an R2 API token with **Object Read & Write** on that bucket only.

### 6.2 Install on the VPS
Copy the script from your computer (deploys do not copy it, so repeat this after changing it):
```bash
ssh root@<VPS_IP> 'mkdir -p /opt/hangbong/bin'
scp scripts/ops/backup-postgres.sh root@<VPS_IP>:/opt/hangbong/bin/
```

Then on the VPS, create the settings file. Keep it separate from `.env`, which the containers load:
```bash
install -m 600 /dev/null /opt/hangbong/backup.env
nano /opt/hangbong/backup.env
```
```text
BACKUP_S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
BACKUP_S3_BUCKET=<your-backup-bucket>
BACKUP_S3_ACCESS_KEY_ID=<access-key-id>
BACKUP_S3_SECRET_ACCESS_KEY=<secret-access-key>
```

Run it once by hand. It must end with `OK:`, and the file must appear in R2:
```bash
/opt/hangbong/bin/backup-postgres.sh
```

Then schedule it. The VPS clock is UTC, so `0 20` is 03:00 in Phnom Penh:
```bash
echo '0 20 * * * root /opt/hangbong/bin/backup-postgres.sh >>/var/log/hangbong-backup.log 2>&1' > /etc/cron.d/hangbong-backup
```

An alert is only sent when the script runs and fails. If the VPS or cron is down, nothing is sent, so check the file dates in R2 from time to time.

### 6.3 What the dump does not include
- **`MASTER_ENCRYPTION_KEY`** and the rest of `/opt/hangbong/.env`: keep a copy in a password manager. Without the key, a restored database cannot decrypt bot tokens, MFA secrets, PayWay keys or digital stock.
- **Uploaded media** in the R2 media bucket.

### 6.4 Test a restore
Do this after the first backup and then every few months. It restores into a scratch database and never touches production data. To test the off-server copy, download a file from the R2 dashboard and copy it to the VPS as `DUMP`.
```bash
cd /opt/hangbong
DUMP=$(ls -1 backups/daily/hangbong_*.dump | tail -n 1)

docker compose exec -T postgres createdb -U hangbong hangbong_restore_test
docker compose exec -T postgres pg_restore -U hangbong -d hangbong_restore_test --no-owner --no-privileges --exit-on-error < "$DUMP"
docker compose exec -T postgres psql -U hangbong -d hangbong_restore_test -c "SELECT count(*) FROM stores" -c "SELECT count(*) FROM orders"
docker compose exec -T postgres dropdb -U hangbong hangbong_restore_test
```

### If you use Dokploy instead
Add the bucket under **Settings -> S3 Destinations** (region `auto`), then in the Compose app open **Backups -> Add Backup**: PostgreSQL, service `postgres`, database and user `hangbong`, schedule `0 3 * * *`, prefix `hangbong-pg/`, keep latest `7`. Click **Run Manually** once and confirm the file appears in R2.

---

## 7. Rollback Plan

1. **GHCR VPS Compose + Vercel**: Run **Actions -> Rollback Environment** in GitHub (`.github/workflows/rollback.yml`) with the previous healthy `target_sha` / `@sha256:...` digest to redeploy `api` & `worker` on the VPS and roll back Vercel.
2. **Dokploy Compose**: Redeploy the prior commit/image in Dokploy and run `vercel rollback` (or promote the previous Vercel deployment).
3. **Database**: Drizzle never runs destructive down-migrations automatically; prefer a forward-fix migration or restore from your R2 `pg_dump` backup while `worker` and `api` are stopped.

---

## 8. Security Hardening & Incident Response

### 8.1 Protect the origin server (VPS firewall)
- Allow only ports `22` (SSH), `80` (HTTP/ACME), and `443` (HTTPS) publicly. Never publish Postgres (`5432`), Redis (`6379`), API (`4000`), or Dokploy (`3000`) to `0.0.0.0`.
- Verify listening ports on the VPS:
  ```bash
  sudo ss -tulpn
  sudo ufw status verbose
  ```
- If you ever switch `api.<mydomain>` from DNS-only to Cloudflare orange-cloud proxy, restrict VPS `80`/`443` ingress to Cloudflare IP ranges (or use Cloudflare Tunnel) and update Fastify `trustProxy` hop handling accordingly.

### 8.2 Review production access logs
`deploy/Caddyfile` emits JSON access logs to stdout (with `Authorization`, `Cookie`, `X-Telegram-Bot-Api-Secret-Token`, and sensitive query parameters redacted). Inspect requests from a suspicious IP (especially any unexpected `200` responses):
```bash
CADDY_CID=$(docker ps --filter "label=com.docker.compose.service=caddy" -q | head -n1)
docker logs --since 1h "$CADDY_CID" 2>&1 | grep "<SUSPICIOUS_IP>"

API_CID=$(docker ps --filter "label=com.docker.compose.service=api" -q | head -n1)
docker logs --since 1h "$API_CID" 2>&1 | grep -E "security-audit|<SUSPICIOUS_IP>"
```

### 8.3 Temporarily block a suspicious IP
Docker-published ports (`80`/`443`) bypass normal `ufw` `INPUT` rules, so block abusive IPs in the `DOCKER-USER` chain:
```bash
# Block
sudo iptables -I DOCKER-USER 1 -s <SUSPICIOUS_IP> -j DROP

# Unblock later
sudo iptables -D DOCKER-USER -s <SUSPICIOUS_IP> -j DROP
```

