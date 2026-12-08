# HangBong SSE Real-Time Operations, Recovery & WebSocket Audit

## 1. Endpoints & Proxy Architecture

- **Dashboard Multiplexed Stream:** `GET /api/v1/realtime/events` (Next.js proxy: `GET /api/realtime/events`)
  - Supports `?storeId=`, `?inboxStoreId=`, `?afterSeq=` (notifications), `?afterInboxSeq=`, `?lastEventId=`, `?impersonationSessionId=`, and header `Last-Event-ID` / `X-Impersonation-Session`.
- **Store Inbox Stream:** `GET /api/v1/stores/:storeId/inbox/events` (Next.js proxy: `GET /api/inbox/[storeId]/events`)
  - Supports `?afterSeq=`, `?lastEventId=`, `?impersonationSessionId=`, and header `Last-Event-ID`.
- **Public KHQR Payment Status Stream:** `GET /api/v1/pay/:token/events` (Next.js proxy: `GET /api/pay/[token]/events`)
  - Public by single-use payment `publicToken`; emits `payment.connected` and live `payment.status_changed`.
- **One-Time Auth Ticket Mint (optional for direct cross-origin EventSource):** `POST /api/v1/realtime/ticket` (redeemed once via `?ticket=`).

All Next.js streaming routes set `export const dynamic = "force-dynamic"`, `cache-control: no-cache, no-transform`, and `x-accel-buffering: no`, and abort the upstream Fastify connection on client cancel or `request.signal` abort ([sse-proxy.ts](../apps/web/lib/sse-proxy.ts)).

---

## 2. External-Consumer Recovery Requirements

External consumers integrating directly with HangBong SSE endpoints **must** implement the following recovery protocol:

1. **Persist Two Watermarks Client-Side:**
   - `lastEventId`: the latest SSE `id:` field received on inbox/stream events (Redis Stream ID format `<ms>-<seq>`).
   - `afterSeq` (plus per-conversation `lastSeenSeq` and `lastNotificationSeq`): the highest PostgreSQL integer `message.seq` / `notification.seq` persisted in client state.
2. **Send Both Checkpoints on Reconnect:**
   - Standard browser `EventSource` sends the `Last-Event-ID` header automatically on native reconnects.
   - Non-browser / custom HTTP clients (or clients recreating `EventSource` after network/tab/timeout transitions) must attach **both** `Last-Event-ID` (or `?lastEventId=...`) **and** `?afterSeq=<highest_message_seq>` (or `?afterInboxSeq=<highest_message_seq>` on `/api/v1/realtime/events`).
3. **Understand Replay Tier Precedence (`RealtimeHub.subscribeStoreInbox`):**
   - **Tier 1 (Redis Stream hot replay):** Stream `sse:store:{storeId}:log` retains `MAXLEN ~ 1,000` events with `TTL = 3,600s` (`SSE_REPLAY_LIMIT = 150` per reconnect). Covers all live inbox frame types: `inbox.message.created`, `inbox.message.status_changed`, `inbox.conversation.updated`, `payment.verified`, `inbox.payment_request.updated`, and user-scoped `inbox.unread_count`.
   - **Tier 2 (PostgreSQL cold fallback via `?afterSeq`):** When the Redis Stream key expired (`> 1h` idle), trimmed past `lastEventId`, or missed `> 150` events, HangBong falls back to `listStoreInboxRecoveryEvents(storeId, userId, afterSeq, limit=100)`, replaying missed `messages` and updated `conversations`.
   - **Tier 3 (Full REST Resync):** Consumers **must** handle:
     - `event: inbox.resync_required` (`reason: "history_truncated" | "replay_window_expired" | "replay_buffer_overflow"`) -> trigger full REST sync (`listConversations`, active conversation `listConversationMessages`, and `listStorePaymentRequests`).
     - Reconnection when `lastEventId` expired AND `?afterSeq` could not capture **standalone payment request transitions** (e.g. `expired` or `review_required` updates that do not insert a new `messages.seq` row): reconcile active payment requests via REST on every `inbox.connected` after disconnect.
4. **Deduplication & Ordering:**
   - Deduplicate `inbox.message.created` by `message.id` (optimistic client temp IDs reconciled by `metadata.clientMessageId`) and notifications by `notification.id`.
   - Slow consumers exceeding `SSE_MAX_PENDING_WRITES = 256` queued wire writes are disconnected on backpressure (`slowConsumersShed`) and must resume using `Last-Event-ID` + `afterSeq`.
5. **Security & Lifecycle Events:**
   - Handle `inbox.access_revoked` (do not infinitely reconnect on `403` / RBAC removal) and `session.revoked` (re-authenticate before reconnecting).
   - For public KHQR checkout tracking (`/api/v1/pay/:token/events`), consumers **must** fall back to `POST /api/v1/pay/:token/check` on SSE `error`, reconnect `open`, visibility resume, and periodic resilience intervals (`8s` disconnected / `20s` while `pending`) so settlement completes even if background KHQR polling or Redis Pub/Sub is degraded.

---

## 3. Observability, Health Checks & Graceful Shutdown

- **Health & Readiness:**
  - `GET /health`: Lightweight liveness probe (`{ data: { ok: true, service } }`).
  - `GET /ready`: Probes PostgreSQL + Redis (3s timeout each), reports `checks.realtimeSubscriber`, live `realtime` hub gauges/counters, and Node `process` RSS/heap/uptime (`apps/api` and `apps/worker`). Returns `503` immediately with `reason: "shutting_down"` once shutdown begins.
- **Prometheus Metrics:**
  - `GET /metrics` (`text/plain; version=0.0.4; charset=utf-8`, zero tenant/user PII labels, rate-limit exempt):
    - `hangbong_sse_clients_active`, `hangbong_sse_subscriptions_active{scope="inbox|order|pay"}`
    - `hangbong_sse_redis_channels_active`, `hangbong_sse_redis_subscriber_ready`
    - `hangbong_sse_events_delivered_total`, `hangbong_sse_events_deduplicated_total`
    - `hangbong_sse_slow_consumers_shed_total`, `hangbong_sse_unread_refreshes_total`
    - `hangbong_sse_replay_total{source="stream|db|overflow"}`, `hangbong_sse_replay_stream_events_total`
    - `hangbong_sse_revocations_total{type="rbac|session"}`, `hangbong_sse_redis_subscriber_events_total{event="error|reconnect"}`
    - Process metrics: `hangbong_process_resident_memory_bytes`, `hangbong_process_heap_used_bytes`, `hangbong_process_cpu_seconds_total`, `hangbong_nodejs_eventloop_utilization`, `hangbong_process_uptime_seconds`.
- **Graceful Shutdown (`SIGTERM` / `SIGINT`):**
  - `apps/api/src/app.ts` uses Fastify `preClose` to flip `shuttingDown = true`, close `storeCacheSubscriber`, and close all SSE/WS sinks (`realtimeHub.close()`, `wsHub.close()`) **before** HTTP `server.close()` drains remaining requests, preventing open-SSE deadlocks.

---

## 4. Unused WebSocket Dependency Audit

| Artifact | Current Usage | Verdict & Safe Removal Path |
|---|---|---|
| [apps/web/app/api/ws/ticket/route.ts](../apps/web/app/api/ws/ticket/route.ts) | **0 callers** in `apps/web/components` or `apps/web/app` (`NotificationsProvider`, `useInboxSocket`, and `PaymentStatusView` all use `EventSource` + SSE proxies). | Safe to remove once no older cached browser clients request `POST /api/ws/ticket`. |
| `@fastify/websocket` ([apps/api/package.json](../apps/api/package.json)) & `GET /api/v1/ws` + `POST /api/v1/ws/ticket` ([notifications/routes.ts](../apps/api/src/modules/notifications/routes.ts)) | Legacy WebSocket endpoint kept active for backward compatibility; still exercised by `auth-password-reset.test.ts` and `unit/ws-hub.test.ts`. Zero active HangBong web UI clients connect to it. | Keep until external API compatibility window closes; then remove route, `@fastify/websocket` dep, and `@types/ws` devDependency cleanly. |
| `@types/ws` ([apps/api/package.json](../apps/api/package.json) `devDependencies`) | **0 direct imports** of `"ws"` in application source; ambient types only alongside `@fastify/websocket`. | Remove together with `@fastify/websocket` when retiring `/api/v1/ws`. |
| [apps/api/src/lib/ws-hub.ts](../apps/api/src/lib/ws-hub.ts) & [ws-hub-pure.ts](../apps/api/src/lib/ws-hub-pure.ts) | `wsHub` singleton is dormant unless `/api/v1/ws` receives connections; however, active API services (`auth/service.ts`, `notifications/service.ts`, `bot/handlers.ts`, `inbox/service.ts`, `inbox/chat-commerce-service.ts`) import `publishInboxEvent` (which calls `publishInboxRealtimeWith`), `publishUserNotifications`, `publishUserEvent`, and `publishSessionRevoked` from `ws-hub.ts`, and `realtime-pure.ts` + `auth-merchant.ts` reuse pure helpers from `ws-hub-pure.ts`. | Consolidate imports to `lib/realtime.ts` and extract shared channel/ticket helpers before deleting `ws-hub.ts`. |
| [apps/api/src/lib/realtime.ts](../apps/api/src/lib/realtime.ts) convenience wrappers (`publishRealtimeInboxEvent`, `publishRealtimeUserNotifications`, `publishRealtimeUserEvent`, `publishRealtimeSessionRevoked`) | **0 external callers** today (service modules still import the equivalent functions from `ws-hub.ts`). | Retained as canonical SSE module exports for gradual migration off `ws-hub.ts`. |
| Dual Redis publish channel `ws:store:{storeId}:inbox` ([realtime-pure.ts](../apps/api/src/lib/realtime-pure.ts), [realtime-publish.ts](../apps/worker/src/realtime-publish.ts)) | Published inside Lua scripts alongside `sse:store:{storeId}:inbox` (`1` extra Redis `PUBLISH` inside single Lua RTT) to preserve legacy `/api/v1/ws` clients and `telegram-outbound.test.ts`. | Remove the `KEYS[3]` `PUBLISH` from Lua once `/api/v1/ws` is retired. |

---

## 5. Production Deployment Configuration

- **Direct Authenticated SSE Topology:**
  - Browser clients request a single-use `30s` ticket from Next.js `POST /api/realtime/ticket` ([ticket/route.ts](../apps/web/app/api/realtime/ticket/route.ts)), which calls Fastify `POST /api/v1/realtime/ticket` and returns `{ ticket, expiresInSeconds, streamOrigin }` ([direct-stream.ts](../apps/web/lib/realtime/direct-stream.ts)).
  - `NotificationsProvider` connects `EventSource` directly to `${streamOrigin}/api/v1/realtime/events?ticket=...`, bypassing Vercel serverless function execution caps. If the direct `EventSource` errors before `onopen`, it automatically falls back to same-origin `/api/realtime/events`.
  - Public payment checkout (`PaymentStatusView`) connects directly to `${directSseOrigin}/api/v1/pay/${token}/events` and falls back to `/api/pay/${token}/events` on pre-open failure, backed by `POST /api/v1/pay/:token/check` polling.
- **Required Environment Variables:**
  - `apps/web` (Vercel):
    - `API_PUBLIC_URL`: Public HTTPS origin of Fastify API (server-side proxy & fallback SSE origin in `NODE_ENV=production`).
    - `NEXT_PUBLIC_SSE_ORIGIN`: Explicit public HTTPS origin for direct browser SSE connections (`https://api.<domain>`). Clear or unset to force same-origin Next.js proxy fallback immediately.
  - `apps/api` (VPS / Docker):
    - `CORS_ORIGIN`: Comma-separated allowed browser origins (must include exact Vercel production + preview domains for direct cross-origin `EventSource` requests). `@fastify/cors` explicitly allows `Last-Event-ID`, `X-Impersonation-Session`, `Authorization`, `Idempotency-Key`, `X-Request-Id`, and `X-Telegram-Bot-Api-Secret-Token`.
    - `METRICS_TOKEN`: High-entropy bearer secret gating `GET /metrics`, `GET /health/proxy-chain`, and detailed `realtime`/`process` fields on `GET /ready`. Without `METRICS_TOKEN` in `NODE_ENV=production`, operational endpoints only respond to direct non-forwarded loopback traffic (`403` otherwise).
    - `SSE_MEMORY_WARN_MB` (default `400`): Process RSS threshold triggering `sse_memory_high` warning alerts and Prometheus alert gauges.
    - `DATABASE_POOL_MAX`: Size per API replica so `(API replicas * DATABASE_POOL_MAX) + (Worker replicas * 3) + ops headroom < Postgres max_connections` (e.g., `15` per API pod for 2–4 pods against `max_connections >= 100`).
  - `apps/worker` (VPS / Docker):
    - `WORKER_HEALTH_PORT`: Worker `/health` and `/ready` probe port (`4001` default).
    - `BAKONG_API_TOKEN` & `BAKONG_API_BASE_URL`: Required by `khqrWorker` (`khqr-poller`) for Tier-2 automatic Bakong reconciliation; outbox retries still run cleanly even if polling skips.
- **Ingress, Proxy & Redis Configuration:**
  - Fastify HTTP timeouts: `requestTimeout: 0` (unlimited stream lifetime), `keepAliveTimeout: 72000` (beats standard `60s` ingress keep-alives), `headersTimeout: 60000`.
  - Reverse proxy (Caddy / Traefik) read idle timeout must exceed `SSE_HEARTBEAT_INTERVAL_MS` (`25,000ms` — recommend `>= 60s` or `0s` / `flush_interval -1`).
  - Redis `maxmemory-policy` **must** be `noeviction` so single-use SSE tickets, `sse:store:{storeId}:log` replay streams (`MAXLEN ~ 1000`, `TTL = 3600s`), and rate-limit buckets are never evicted under memory pressure.
- **Per-Route Rate Limits (`rate-limit`):**
  - `POST /api/v1/realtime/ticket`: `600 / 1 minute` per user/IP (`30s` single-use TTL, Redis-backed single-consumption atomic `GETDEL`).
  - `GET /api/v1/realtime/events` & `GET /api/v1/stores/:storeId/inbox/events`: `3,000 / 1 minute` (JWT HMAC checked before DB, max `SSE_MAX_CONNECTIONS_PER_USER = 10`).
  - `GET /api/v1/pay/:token/events` & `GET /api/v1/pay/:token/events` public ticketless route: `300 / 1 minute` per client IP.

---

## 6. Monitoring & Alert Rules

- **Built-in Structured Log Monitors:**
  - `apps/api` runs a 30s `.unref()` monitor ([app.ts](../apps/api/src/app.ts)) evaluating `evaluateSseHealthAlerts()` and emitting JSON logs under `scope: "sse-monitor"`.
  - `apps/worker` runs a 60s `.unref()` monitor ([index.ts](../apps/worker/src/index.ts)) calling `countStuckOutboxEvents(3, 2)` and emitting JSON logs under `scope: "worker-monitor"` with `alert: "outbox_backlog"`.
- **Prometheus Alert Rules ([sse-alerts.yml](../ops/prometheus/sse-alerts.yml), `Authorization: Bearer $METRICS_TOKEN`):**

| Alert Name | Condition | Severity | Meaning |
|---|---|---|---|
| `SseSubscriberUnhealthy` | `hangbong_sse_alerts_active{alert="sse_subscriber_unhealthy"} == 1` | Critical | Connected SSE clients > 0 while Redis pub/sub subscriber is not `ready`. |
| `SseSlowConsumerShedSpike` | `increase(hangbong_sse_slow_consumers_shed_total[1m]) >= 10` | Warning | >= 10 clients exceeded `256` queued wire frames and were disconnected for backpressure protection. |
| `SseReplayOverflow` | `hangbong_sse_alerts_active{alert="sse_replay_overflow"} == 1` | Warning | Reconnect burst exceeded `SSE_MAX_REPLAY_BUFFER`; clients fell back to REST resync. |
| `SseEventLoopSaturated` | `hangbong_nodejs_eventloop_utilization >= 0.85` | Warning / Critical (`>= 0.95`) | API event loop approaching saturation; scale out pods or throttle bursts. |
| `SseMemoryHigh` | `hangbong_process_resident_memory_bytes / 1048576 >= SSE_MEMORY_WARN_MB` | Warning | Pod RSS approaching container limit; inspect open client counts (`2,500` clients ~= `252 MB` RSS). |
| `WorkerOutboxBacklog` | `scope="worker-monitor" alert="outbox_backlog" count > 0` | Warning | `outbox_events` stuck unprocessed (`attempts >= 3` or age `> 2m`). |

---

## 7. Deployment & Rollback Runbook

1. **Ordered Rollout:**
   - Apply PostgreSQL migrations (`pnpm --filter @hangbong/db db:migrate`) first if any schema changes are present.
   - Roll `@hangbong/worker` (ensure `startKhqrWorker` + outbox monitor healthy on `:4001/ready`) and `@hangbong/api` (check `/ready` returns `200` with `checks.db = "ok"`, `checks.redis = "ok"`, `checks.realtimeSubscriber = "ok"`, and `GET /metrics` returns `200` only with `METRICS_TOKEN`).
   - Deploy `apps/web` on Vercel with `API_PUBLIC_URL` and `NEXT_PUBLIC_SSE_ORIGIN` configured. Verify preflight `OPTIONS` / `EventSource` directly to `${NEXT_PUBLIC_SSE_ORIGIN}/api/v1/realtime/events?ticket=...` returns `200` and CORS headers match.
   - With `SSE_TEST_TOKEN` and `METRICS_TOKEN` exported in your shell, run automated WAN + `7,200s` soak acceptance against deployed staging: `pnpm --filter @hangbong/api verify:sse:staging -- --api-url=https://api.<staging> --web-url=https://web.<staging> --store-id=<uuid> --soak-seconds=7200` ([sse-staging-acceptance.ts](../apps/api/scripts/sse-staging-acceptance.ts)).
2. **Zero-Restart Proxy-Only Rollback (Direct SSE Issue / CORS Misconfiguration):**
   - Unset or remove `NEXT_PUBLIC_SSE_ORIGIN` in Vercel environment variables (if `API_PUBLIC_URL` fallback should also be avoided, deploy previous `apps/web` alias) -> Next.js `POST /api/realtime/ticket` returns `{ ticket: null, streamOrigin: null }`, and clients seamlessly use `/api/realtime/events` without touching `@hangbong/api`.
3. **Full Release Rollback:**
   - Re-promote the prior Vercel production deployment AND roll back `@hangbong/api` and `@hangbong/worker` container digests via `Rollback Environment` (`SIGTERM` drains live SSE connections cleanly in `< 50ms` via `preClose`). Do not downgrade PostgreSQL migrations destructively; forward-fix any schema mismatch.

---

## 8. Incident Recovery Playbook

- **Redis Failover / `sse_subscriber_unhealthy`:**
  - Verify Redis connectivity (`redis-cli ping`, `CONFIG GET maxmemory-policy` == `noeviction`). `RealtimeHub` auto-reconnects Redis subscriber (`retryStrategy`); once healthy, connected clients automatically reconcile via `afterSeq` / `Last-Event-ID`. If stuck, restart affected API pod (`SIGTERM` triggers browser auto-reconnect to healthy pods).
- **Reconnect Storm / Event Loop Saturation (`sse_event_loop_saturated`):**
  - Check `hangbong_sse_clients_active` and `hangbong_sse_replay_total{source=...}`. Confirm DB pool isn't throttled (`DATABASE_POOL_MAX * instances < max_connections`). Scale horizontal API containers behind your reverse proxy; sticky sessions are not required because pub/sub and replay streams live in Redis.
- **Worker Crash / `outbox_backlog` / Bakong Poller Stall:**
  - Check `@hangbong/worker` logs (`worker-error`, `khqr-poller`, `worker-monitor`) and `/ready`. Verify `BAKONG_API_TOKEN` validity (`bakong_http_error` / `unauthorized` logs). Remember customer checkouts remain protected by idempotent `verifyPaymentRequestAtomically` via `POST /api/v1/pay/:token/check`, and restarting the worker drains remaining unclaimed `outbox_events` automatically (note repeated transient failures stop claiming at `MAX_OUTBOX_ATTEMPTS = 10`).
  - Inspect dead-lettered rows via guarded platform-admin API `GET /api/v1/admin/outbox/dead-letter` and reset them safely (audited in `platform_audit_logs`) via `POST /api/v1/admin/outbox/requeue` (or SQL `UPDATE outbox_events SET attempts = 0, last_error = NULL WHERE processed_at IS NULL AND attempts >= 10`) once upstream Telegram/Redis recovers.
